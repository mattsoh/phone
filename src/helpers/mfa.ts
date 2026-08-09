import sendSlackMessage from './sendSlackMessage';
import forwardSms from './forwardSms';
import parseCode from './parseCode';
import prisma from '../utils/prisma';

export async function handleTwilioMessage(message: TwilioMessage) {
	const code = parseCode(message.Body);

	// Deliver first. The database is an append-only audit log that nothing ever
	// reads back, so it must never sit between an incoming passcode and the two
	// places you actually read it. Each destination catches its own errors so a
	// failure in one doesn't stop the other.
	const [slackMessage] = await Promise.all([
		sendSlackMessage({
			code,
			body: message.Body,
			from: message.From,
			to: message.To,
			messageSid: message.MessageSid,
		}).catch((err) => {
			console.error('Failed to send Slack message', err);
			return null;
		}),
		forwardSms(message).catch((err) =>
			console.error('Failed to forward SMS', err)
		),
	]);

	// Then record what happened. Losing this loses an audit row, not a passcode.
	await record(message, code, slackMessage).catch((err) =>
		console.error('Failed to record message in the database', err)
	);
}

async function record(
	message: TwilioMessage,
	code: string | null,
	slackMessage: { channel?: string; ts?: string } | null
) {
	const twilioMessage = await prisma.twilioMessage.create({
		data: {
			raw: message,
			messageSid: message.MessageSid,
			to: message.To,
			from: message.From,
			body: message.Body,
		},
	});

	const passcode = await prisma.passcode.create({
		data: {
			code,
			twilioMessageId: twilioMessage.id,
		},
	});

	if (slackMessage?.ts) {
		await prisma.slackMessage.create({
			data: {
				channel: slackMessage.channel,
				ts: slackMessage.ts,
				passcodeId: passcode.id,
			},
		});
	}
}

export type TwilioMessage = {
	ToCountry: string;
	ToState: string;
	SmsMessageSid: string;
	NumMedia: string;
	ToCity: string;
	FromZip: string;
	SmsSid: string;
	FromState: string;
	SmsStatus: string;
	FromCity: string;
	Body: string;
	FromCountry: string;
	To: string;
	ToZip: string;
	NumSegments: string;
	MessageSid: string;
	AccountSid: string;
	From: string;
	ApiVersion: string;
};
