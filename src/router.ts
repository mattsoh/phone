import express, { Router, Request, Response } from 'express';
import { receiver as slackReceiver } from './utils/slack';
import { handleTwilioMessage } from './helpers/mfa';
import forwardCall, {
	handleDialStatus,
	DIAL_STATUS_PATH,
} from './helpers/forwardCall';
import { handleTranscription, TRANSCRIPTION_PATH } from './helpers/voicemail';
import { verifyTwilioRequest } from './utils/twilioWebhook';
import sourceCommit from './helpers/sourceCommit';
import prisma from './utils/prisma';

const TWILIO_NO_REPLY = '<Response></Response>';

const router: Router = express.Router();

// Slack Bolt.js (mount before body-parser)
router.use('/slack/events', slackReceiver.router);

// Express body-parser. These parser middlewares MUST be after Slack Bolt.
// (Bolt only takes raw requests)
router.use(express.json());
router.use(express.urlencoded({ extended: true }));

// Home page
router.get('/', (req: Request, res: Response) => {
	res.redirect('https://github.com/mattsoh/mfa');
});

// Health check endpoint. `/ping` is kept as an alias for backwards compat.
const healthCheck = async (req: Request, res: Response) => {
	let body = 'healthy!';

	const hash = await sourceCommit();
	if (hash) {
		body += `\n\nBuild ${hash.slice(0, 7)}`;
	}

	// Verify the application can reach the database. A lightweight `SELECT 1`
	// confirms both connectivity and that we can execute queries.
	try {
		await prisma.$queryRaw`SELECT 1`;
	} catch (err) {
		console.error('Healthcheck failed: unable to reach the database', err);
		res
			.status(500)
			.send(`${body}\n\nUnhealthy: unable to connect to the database`);
		return;
	}

	res.send(body);
};

router.get('/up', healthCheck);
router.get('/ping', healthCheck);

// Receive incoming SMS from Twilio
// https://www.twilio.com/docs/messaging/guides/webhook-request
router.post(
	'/twilio/messaging',
	verifyTwilioRequest,
	async (req: Request, res: Response) => {
		// Don't reply to incoming sms message
		res.type('text/xml').send(TWILIO_NO_REPLY);

		// We've already responded, so swallow errors here rather than letting
		// them escape as an unhandled rejection — Express doesn't catch those
		// from async handlers, and Node exits the process on them.
		try {
			await handleTwilioMessage(req.body);
		} catch (err) {
			console.error('Failed to handle incoming SMS', err);
		}
	}
);

// Receive incoming calls from Twilio and forward them on
// https://www.twilio.com/docs/voice/twiml#twilios-request-to-your-application
router.post(
	'/twilio/voice',
	verifyTwilioRequest,
	(req: Request, res: Response) => {
		console.log(req.body);

		res.type('text/xml').send(forwardCall(req.body));
	}
);

// Twilio reports back here once the forwarded call ends (or goes unanswered)
router.post(DIAL_STATUS_PATH, verifyTwilioRequest, (req, res) => {
	console.log(req.body);

	res.type('text/xml').send(handleDialStatus(req.body));
});

// Twilio delivers the transcription of a recorded call here
router.post(TRANSCRIPTION_PATH, verifyTwilioRequest, async (req, res) => {
	console.log(req.body);

	res.type('text/xml').send(TWILIO_NO_REPLY);

	try {
		await handleTranscription(req.body);
	} catch (err) {
		console.error('Failed to handle call transcription', err);
	}
});

export default router;
