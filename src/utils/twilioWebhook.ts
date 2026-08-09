import twilio from 'twilio';
import { RequestHandler } from 'express';

// The base URL Twilio uses to reach this app (e.g. `https://mfa.example.com`).
//
// Twilio signs each webhook with an HMAC over the exact URL it requested. Behind
// a proxy (Heroku, ngrok, Cloudflare) the request we receive doesn't look like
// the one Twilio sent — the protocol is http rather than https — so we pin the
// public origin here instead of inferring it.
const PUBLIC_URL = process.env.PUBLIC_URL;

/**
 * Verifies that a request actually came from Twilio, rejecting it with a 403
 * otherwise. Must be mounted after the body-parser middleware, since the
 * signature covers the POST parameters.
 */
export const verifyTwilioRequest: RequestHandler = (req, res, next) => {
	// Note: we pass `host`/`protocol` rather than `url`, because `url` is used
	// verbatim as the *full* URL — it would have to include the path, which
	// differs per route.
	const middleware = twilio.webhook(
		process.env.TWILIO_AUTH_TOKEN,
		PUBLIC_URL
			? { protocol: parsed().protocol, host: parsed().host }
			: {} // Fall back to inferring from the request (local development)
	);

	return middleware(req, res, next);
};

/**
 * Builds an absolute URL for a Twilio callback. Falls back to a relative path
 * when no public URL is configured — Twilio resolves those against the URL of
 * the request that returned the TwiML.
 */
export function callbackUrl(path: string): string {
	if (!PUBLIC_URL) return path;

	return `${PUBLIC_URL.replace(/\/$/, '')}${path}`;
}

function parsed() {
	const url = new URL(PUBLIC_URL);

	return {
		protocol: url.protocol.replace(/:$/, ''), // `https:` -> `https`
		host: url.host, // Includes the port, if any
	};
}
