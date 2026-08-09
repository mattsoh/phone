import sendSlackMessage from './sendSlackMessage';
import forwardSms from './forwardSms';
import parseCode from './parseCode';
import prisma from '../utils/prisma';

export async function handleTwilioMessage(message: TwilioMessage) {
	const twilioMessage = await prisma.twilioMessage.create({
		data: {
			raw: message,
			messageSid: message.MessageSid,
			to: message.To,
			from: message.From,
			body: message.Body,
		},
	});
	console.log(twilioMessage);

	const passcode = await prisma.passcode.create({
		data: {
			code: parseCode(message.Body),
			twilioMessageId: twilioMessage.id,
		},
		include: {
			twilioMessage: true,
		},
	});
	console.log(passcode);

	// Deliver to both destinations. Each catches its own errors so that a
	// failure in one doesn't stop the other from getting the passcode out.
	await Promise.all([
		sendSlackMessage(passcode).catch((err) =>
			console.error('Failed to send Slack message', err)
		),
		forwardSms(message).catch((err) =>
			console.error('Failed to forward SMS', err)
		),
	]);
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
