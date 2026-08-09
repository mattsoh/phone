import twilio, { Twilio } from 'twilio';

let client: Twilio;

/**
 * The Twilio REST client, constructed on first use.
 *
 * The SDK throws when credentials are missing, so building it at import time
 * would crash the app at boot rather than at the point where we actually try to
 * send something.
 */
export default function twilioClient(): Twilio {
	if (!client) {
		client = twilio(
			process.env.TWILIO_ACCOUNT_SID,
			process.env.TWILIO_AUTH_TOKEN
		);
	}

	return client;
}
