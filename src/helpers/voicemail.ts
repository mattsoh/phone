import { slack } from '../utils/slack';
import { mention } from '../utils/notify';
import { metaElements, quote } from './sendSlackMessage';
import parseCode from './parseCode';

// Where Twilio delivers the transcription of a recorded call
export const TRANSCRIPTION_PATH = '/twilio/voice/transcription';

export async function handleTranscription(transcription: TwilioTranscription) {
	const failed =
		transcription.TranscriptionStatus !== 'completed' ||
		!transcription.TranscriptionText?.trim();

	// A transcription can fail (silence, background noise, an unsupported
	// language), so fall back to the recording rather than dropping the call.
	const body = failed
		? '_Could not transcribe this call — listen to the recording._'
		: quote(transcription.TranscriptionText);

	const code = failed ? null : parseCode(transcription.TranscriptionText);

	const blocks = [];

	// Ping whoever owns this number so it reaches their phone, not just Slack
	if (mention()) {
		blocks.push({
			type: 'section',
			text: { type: 'mrkdwn', text: mention().trim() },
		});
	}

	if (code) {
		blocks.push({
			type: 'section',
			text: { type: 'mrkdwn', text: `*\`${code}\`*` }, // Bold and `code`
		});
	}

	blocks.push({
		type: 'section',
		text: { type: 'mrkdwn', text: `:telephone_receiver: Missed call\n${body}` },
	});

	blocks.push({
		type: 'context',
		elements: metaElements([
			['From', transcription.From],
			['To', transcription.To],
			['Recording', `<${transcription.RecordingUrl}|Listen>`],
			['Twilio CallSid', transcription.CallSid],
		]),
	});

	let text = failed
		? `Missed call from ${transcription.From} (could not transcribe)`
		: `Missed call: ${transcription.TranscriptionText}`;
	if (code) {
		// Prefix with code (if found)
		text = `[${code}] ` + text;
	}
	// Drives the mobile push notification, which reads `text` rather than blocks
	text = mention() + text;

	const response = await slack.client.chat.postMessage({
		channel: process.env.SLACK_MFA_CHANNEL_ID,
		text,
		blocks,
	});
	console.log(response);
}

// https://www.twilio.com/docs/voice/twiml/record#transcribecallback
export type TwilioTranscription = {
	AccountSid: string;
	CallSid: string;
	CallStatus: string;
	From: string;
	To: string;
	RecordingSid: string;
	RecordingUrl: string;
	TranscriptionSid: string;
	TranscriptionStatus: 'completed' | 'failed';
	TranscriptionText: string;
	TranscriptionUrl: string;
};
