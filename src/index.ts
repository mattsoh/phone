import dotenv from 'dotenv';
dotenv.config(); // Load environment variables from .env file

import express from 'express';
import helmet from 'helmet';
var morgan = require('morgan'); // must be required otherwise tsc complains

import router from './router';
import errorHandlers from './helpers/errorHandlers';
import sourceCommit from './helpers/sourceCommit';
import forwardLogsToSlack from './utils/logForwarding';
import { notifyNow } from './utils/notify';

const PORT = process.env.PORT || 3000;

// Mirror console output into Slack. Installed before anything else so that
// start-up failures are forwarded too.
forwardLogsToSlack();

// Last line of defence. Node exits on an unhandled rejection, and a crashed
// process delivers no passcodes at all until someone restarts it — staying up
// in a degraded state beats going dark.
process.on('unhandledRejection', (err) => {
	console.error('Unhandled promise rejection', err);
});

const app = express();

// Heroku, ngrok, and friends terminate TLS in front of us. Without this,
// `req.protocol` reads as http, and Twilio signature verification compares
// against the wrong URL and rejects every webhook.
app.set('trust proxy', true);

// Log all requests
router.use(morgan('short'));

// Secure app with HTTP headers
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

// Add paths
app.use(router);

// Handle errors
app.use(errorHandlers);

app.listen(PORT, async () => {
	console.log(
		'\n=============================\n' +
			`Server listening on port ${PORT}` +
			'\n=============================\n'
	);

	// Surface configuration problems at boot rather than mid-call
	const set = (name: string) => (process.env[name] ? 'set' : 'MISSING');
	console.log(
		`Public URL:      ${process.env.PUBLIC_URL || 'MISSING (inferred per-request)'}\n` +
			`Twilio auth:     ${set('TWILIO_AUTH_TOKEN')}\n` +
			`Slack token:     ${set('SLACK_BOT_USER_OAUTH_TOKEN')}\n` +
			`Slack channel:   ${process.env.SLACK_MFA_CHANNEL_ID || 'MISSING'}\n` +
			`Forward SMS to:  ${process.env.FORWARD_SMS_TO || 'disabled'}\n` +
			`Forward calls to:${process.env.FORWARD_CALLS_TO || 'disabled (voicemail only)'}\n`
	);

	// Announce the deploy. No mention — this is routine, and pinging on every
	// restart would train you to ignore the ones that matter.
	const hash = await sourceCommit();
	await notifyNow(
		`:rocket: MFA restarted${hash ? ` on build \`${hash.slice(0, 7)}\`` : ''} — ` +
			`SMS forwarding ${process.env.FORWARD_SMS_TO ? 'on' : 'off'}, ` +
			`call forwarding ${process.env.FORWARD_CALLS_TO ? 'on' : 'off'}`
	);
});
