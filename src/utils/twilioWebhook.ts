import twilio from 'twilio';
import { Request, RequestHandler } from 'express';

// The base URL Twilio uses to reach this app (e.g. `https://mfa.example.com`).
//
// Twilio signs each webhook with an HMAC over the exact URL it requested. Behind
// a proxy (Heroku, ngrok, Cloudflare) the request we receive doesn't look like
// the one Twilio sent — the protocol is http rather than https — so we pin the
// public origin here instead of inferring it.
const PUBLIC_URL = process.env.PUBLIC_URL;

/**
 * Verifies that a request actually came from Twilio, rejecting it otherwise.
 * Must be mounted after the body-parser middleware, since the signature covers
 * the POST parameters.
 *
 * This is hand-rolled rather than `twilio.webhook()` so that a rejection can say
 * *why* it was rejected — the built-in middleware returns a bare 403, which
 * surfaces as an unexplained "application error" on the call.
 */
export const verifyTwilioRequest: RequestHandler = (req, res, next) => {
	const authToken = process.env.TWILIO_AUTH_TOKEN;
	const signature = req.header('X-Twilio-Signature');
	const url = requestUrl(req);

	if (!authToken) {
		console.error(
			'[twilio] TWILIO_AUTH_TOKEN is not set, so webhook signatures cannot be verified'
		);
		res.status(500).type('text/plain').send('Webhook verification not configured');
		return;
	}

	if (!signature) {
		console.error(
			`[twilio] Rejected ${req.method} ${req.originalUrl}: no X-Twilio-Signature ` +
				`header. This request did not come from Twilio.`
		);
		res.status(400).type('text/plain').send('Missing X-Twilio-Signature');
		return;
	}

	if (!twilio.validateRequest(authToken, signature, url, req.body || {})) {
		console.error(
			`[twilio] Rejected ${req.method} ${req.originalUrl}: signature mismatch.\n` +
				`  Checked against: ${url}\n` +
				`  That must match the URL configured in the Twilio Console exactly, ` +
				`including the scheme and any port.\n` +
				`  ${
					PUBLIC_URL
						? 'It comes from PUBLIC_URL — check it against the Console.'
						: 'PUBLIC_URL is unset, so it was inferred from the request. Set ' +
						  'PUBLIC_URL if this app runs behind a proxy.'
				}`
		);
		res.status(403).type('text/plain').send('Twilio request validation failed');
		return;
	}

	next();
};

/**
 * Builds an absolute URL for a Twilio callback. Falls back to a relative path
 * when no public URL is configured — Twilio resolves those against the URL of
 * the request that returned the TwiML.
 */
export function callbackUrl(path: string): string {
	if (!PUBLIC_URL) return path;

	return `${base()}${path}`;
}

// The URL Twilio would have signed for this request
function requestUrl(req: Request): string {
	if (PUBLIC_URL) return `${base()}${req.originalUrl}`;

	// Relies on `trust proxy` being set, otherwise the protocol reads as http
	return `${req.protocol}://${req.get('host')}${req.originalUrl}`;
}

// Only meaningful when PUBLIC_URL is set; callers check first.
function base(): string {
	return (PUBLIC_URL || '').replace(/\/$/, '');
}
