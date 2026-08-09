import { slack } from '../utils/slack';
import { mention } from '../utils/notify';

// Everything needed to render the message, deliberately independent of the
// database so that a passcode can be delivered without one.
export type Passcode = {
	code: string | null;
	body: string;
	from: string;
	to: string;
	messageSid: string;
};

export default async function sendSlackMessage(passcode: Passcode) {
	const response = await slack.client.chat.postMessage(
		buildSlackMessage({ channel: process.env.SLACK_MFA_CHANNEL_ID, passcode })
	);

	// Returned so the caller can record where this ended up
	return { channel: response.channel, ts: response.ts };
}

function buildSlackMessage({
	channel,
	passcode,
}: {
	channel: string;
	passcode: Passcode;
}) {
	const blocks = [];

	// Ping whoever owns this number so it reaches their phone, not just Slack
	if (mention()) {
		blocks.push({
			type: 'section',
			text: { type: 'mrkdwn', text: mention().trim() },
		});
	}

	// Easy-to-copy parsed code (if found)
	if (passcode.code) {
		blocks.push({
			type: 'section',
			text: {
				type: 'mrkdwn',
				text: `*\`${passcode.code}\`*`, // Bold and `code`
			},
		});
	}

	// Twilio message body
	blocks.push({
		type: 'section',
		text: {
			type: 'mrkdwn',
			text: quote(passcode.body),
		},
	});

	// Context footer
	blocks.push({
		type: 'context',
		elements: metaElements([
			['From', passcode.from],
			['To', passcode.to],
			['Twilio MessageSid', passcode.messageSid],
		]),
	});

	let text = passcode.body;
	if (passcode.code) {
		// Prefix with code (if found)
		text = `[${passcode.code}] ` + text;
	}
	// Drives the mobile push notification, which reads `text` rather than blocks
	text = mention() + text;

	return { channel, text, blocks };
}

// Builds the elements of a Slack `context` block, skipping any entry whose
// value is undefined or empty.
export function metaElements(entries: Array<[string, string]>) {
	return entries
		.filter(([, value]) => value !== undefined && !!value?.trim())
		.map(([title, value]) => ({
			type: 'mrkdwn',
			text: `*${title}:* ${value}`,
		}));
}

const QUOTE_PREFIX = '>';
export function quote(text: string) {
	return QUOTE_PREFIX + text.split('\n').join(`\n${QUOTE_PREFIX}`);
}
