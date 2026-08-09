import { inspect } from 'util';
import { mention, notify } from './notify';

// console.log is noisy — every Slack API response and Twilio payload gets
// dumped — so it's opt-in. Errors and warnings forward by default.
const FORWARD_EVERYTHING = process.env.SLACK_LOG_ALL === 'true';

/**
 * Mirrors console output into Slack.
 *
 * Note this deliberately does not capture morgan's HTTP access log: morgan
 * writes straight to process.stdout rather than through console, so every
 * Twilio webhook would otherwise become a Slack message.
 */
export default function forwardLogsToSlack() {
	patch('error', ':rotating_light:', true);
	patch('warn', ':warning:', false);

	if (FORWARD_EVERYTHING) patch('log', '', false);
}

function patch(
	level: 'log' | 'warn' | 'error',
	icon: string,
	shouldMention: boolean
) {
	const original = console[level].bind(console);

	console[level] = (...args: any[]) => {
		original(...args);

		try {
			const prefix = `${shouldMention ? mention() : ''}${icon}`.trim();
			notify(`${prefix ? prefix + '\n' : ''}${fence(args)}`);
		} catch {
			// Logging must never break the thing it's logging about
		}
	};
}

function fence(args: any[]): string {
	const body = args
		.map((arg) => {
			if (arg instanceof Error) return arg.stack || arg.message;
			if (typeof arg === 'string') return arg;

			return inspect(arg, { depth: 3 });
		})
		.join(' ');

	return '```\n' + body + '\n```';
}
