import { Prisma } from '@prisma/client';
import { slack } from '../utils/slack';
import prisma from '../utils/prisma';

type PasscodeWithTwilioMessage = Prisma.PasscodeGetPayload<{
	include: { twilioMessage: true };
}>;

export default async function sendSlackMessage(
	passcode: PasscodeWithTwilioMessage
) {
	const response = await slack.client.chat.postMessage(
		buildSlackMessage({ channel: process.env.SLACK_MFA_CHANNEL_ID, passcode })
	);
	console.log(response);

	const slackMessage = await prisma.slackMessage.create({
		data: {
			channel: response.channel,
			ts: response.ts,
			passcodeId: passcode.id,
		},
	});
	console.log(slackMessage);
}

function buildSlackMessage({
	channel,
	passcode,
}: {
	channel: string;
	passcode: PasscodeWithTwilioMessage;
}) {
	const blocks = [];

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
			text: quote(passcode.twilioMessage.body),
		},
	});

	// Context footer
	blocks.push({
		type: 'context',
		elements: metaElements([
			['From', passcode.twilioMessage.from],
			['To', passcode.twilioMessage.to],
			['Twilio MessageSid', passcode.twilioMessage.messageSid],
		]),
	});

	let text = passcode.twilioMessage.body;
	if (passcode.code) {
		// Prefix with code (if found)
		text = `[${passcode.code}] ` + text;
	}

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
