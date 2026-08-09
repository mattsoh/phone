import twilio from 'twilio';
import { callbackUrl } from '../utils/twilioWebhook';
import { TRANSCRIPTION_PATH } from './voicemail';

const VoiceResponse = twilio.twiml.VoiceResponse;

// Where Twilio reports the outcome of the forwarding attempt
export const DIAL_STATUS_PATH = '/twilio/voice/status';

// Which number your phone sees as the caller.
//
// `caller` shows the original caller's number, so you know who's actually
// calling. Twilio only permits this when dialing out from a call that came in
// to one of your own numbers, which is exactly what we're doing here — but some
// carriers/countries reject the passthrough, which fails the call outright
// (Twilio error 13214). Switch to `twilio` if you hit that: every forwarded
// call then shows your Twilio number instead.
const CALLER_ID: 'caller' | 'twilio' = 'caller';

// How long to ring your phone before giving up and taking a message
const RING_SECONDS = 20;

// Twilio only transcribes recordings up to two minutes long
const MAX_RECORDING_SECONDS = 120;

export default function forwardCall(call: TwilioCall): string {
	const response = new VoiceResponse();
	const to = process.env.FORWARD_CALLS_TO;

	if (!to || to === call.From) {
		// Either forwarding is disabled, or the forwarding target is calling
		// their own line (dialing them back would just ring themselves). Take a
		// message rather than dropping the call — an automated passcode reader
		// only calls once.
		return voicemail(response);
	}

	const dial = response.dial({
		callerId: CALLER_ID === 'caller' ? call.From : call.To,
		timeout: RING_SECONDS,
		action: callbackUrl(DIAL_STATUS_PATH),
		// Don't mark the call as answered until you actually pick up. Without
		// this, Twilio answers immediately and an automated passcode reader
		// starts talking while your phone is still ringing — so you'd miss the
		// first half of the code.
		answerOnBridge: true,
	});
	dial.number(to);

	return response.toString();
}

/**
 * Runs once the forwarding attempt finishes. If nobody picked up, record the
 * call so the passcode still reaches Slack.
 */
export function handleDialStatus(status: TwilioDialStatus): string {
	const response = new VoiceResponse();

	if (status.DialCallStatus === 'completed' || status.DialCallStatus === 'answered') {
		// The call was forwarded and has ended — nothing left to do
		response.hangup();
		return response.toString();
	}

	return voicemail(response);
}

function voicemail(response: InstanceType<typeof VoiceResponse>): string {
	// The prompt is as much for automated callers as human ones: passcode
	// systems listen for a voicemail greeting before reading out the code.
	response.say('Please leave a message after the tone.');

	response.record({
		transcribe: true,
		transcribeCallback: callbackUrl(TRANSCRIPTION_PATH),
		maxLength: MAX_RECORDING_SECONDS,
	});

	response.hangup();

	return response.toString();
}

export type TwilioCall = {
	AccountSid: string;
	ApiVersion: string;
	CallSid: string;
	CallStatus: string;
	Called: string;
	Caller: string;
	Direction: string;
	From: string;
	To: string;
	FromCity?: string;
	FromCountry?: string;
	FromState?: string;
	FromZip?: string;
	ToCity?: string;
	ToCountry?: string;
	ToState?: string;
	ToZip?: string;
};

// https://www.twilio.com/docs/voice/twiml/dial#action
export type TwilioDialStatus = TwilioCall & {
	DialCallStatus:
		| 'completed'
		| 'answered'
		| 'busy'
		| 'no-answer'
		| 'failed'
		| 'canceled';
	DialCallSid?: string;
	DialCallDuration?: string;
};
