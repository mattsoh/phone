import { slack } from './slack';

// Operational messages (errors, deploys) go here. Falls back to the passcode
// channel so this works with no extra configuration.
function logChannel(): string | undefined {
	return process.env.SLACK_LOG_CHANNEL_ID || process.env.SLACK_MFA_CHANNEL_ID;
}

/**
 * `<@U123> ` when SLACK_MENTION_USER_ID is set, otherwise an empty string.
 *
 * Must sit outside any code fence or blockquote to actually notify — Slack
 * doesn't resolve mentions inside preformatted text.
 */
export function mention(): string {
	const user = process.env.SLACK_MENTION_USER_ID;

	return user ? `<@${user}> ` : '';
}

// Slack allows roughly one message per second per channel, and a burst of
// errors will exceed that. Lines are buffered briefly and posted as one message
// rather than one API call each.
const FLUSH_MS = 1000;
const MAX_CHARS = 2500;
// Bounds the damage if something ever manages to log an error while we're
// reporting an error.
const MAX_BUFFERED = 50;

let buffer: string[] = [];
let timer: NodeJS.Timeout | null = null;

/** Queues a message for delivery to the log channel. Never throws. */
export function notify(text: string) {
	if (!logChannel()) return;
	if (buffer.length >= MAX_BUFFERED) return;

	buffer.push(text);

	if (!timer) {
		timer = setTimeout(flush, FLUSH_MS);
		// Don't hold the process open just to flush logs
		timer.unref();
	}
}

/** Posts immediately and waits for it. Never throws. */
export async function notifyNow(text: string) {
	const channel = logChannel();
	if (!channel) return;

	try {
		await slack.client.chat.postMessage({ channel, text });
	} catch (err) {
		reportFailure(err);
	}
}

async function flush() {
	timer = null;

	const lines = buffer;
	buffer = [];
	if (!lines.length) return;

	let text = lines.join('\n');
	if (text.length > MAX_CHARS) {
		text = `${text.slice(0, MAX_CHARS)}\n… (truncated)`;
	}

	await notifyNow(text);
}

function reportFailure(err: unknown) {
	// Deliberately writes to stderr rather than console.error: console is patched
	// to forward into here, so reporting a Slack failure with it would loop.
	process.stderr.write(`[notify] Could not post to Slack: ${err}\n`);
}
