import twilioClient from '../utils/twilio';
import { TwilioMessage } from './mfa';

export default async function forwardSms(message: TwilioMessage) {
	const to = process.env.FORWARD_SMS_TO;
	if (!to) return; // Forwarding is opt-in

	// If the forwarding target is the one texting the Twilio number, don't echo
	// their own message back to them.
	if (to === message.From) {
		console.log(`Not forwarding: ${to} is the sender of this message`);
		return;
	}

	// Sending a number a message from itself is rejected by Twilio (error 21612)
	if (to === message.To) {
		console.error(
			`Not forwarding: FORWARD_SMS_TO (${to}) is the Twilio number itself. ` +
				`It should be your personal number.`
		);
		return;
	}

	// Keep the original body first (and unmodified) so that iOS/Android can
	// still detect and autofill the passcode from the forwarded message.
	const body = `${message.Body}\n\n— forwarded from ${message.From}`;

	const forwarded = await twilioClient().messages.create({
		to,
		from: message.To, // The Twilio number that received the SMS
		body,
	});
	console.log(forwarded);
}
