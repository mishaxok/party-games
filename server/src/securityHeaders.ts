import type { ServerResponse } from 'node:http';

/**
 * What the browser may load and run on our pages: only what comes from our own address.
 * The second line of defence after React's escaping: even if somebody's text became HTML one day,
 * its scripts would not run and could not send anything to another server.
 */
const CSP: Record<string, string> = {
  // Everything not named below: images, fonts, the manifest…
  'default-src': "'self'",
  // Never add 'unsafe-inline' or 'unsafe-eval' here: without them injected code does not run.
  'script-src': "'self'",
  // React sets style={{…}} from the script, which is allowed; style="…" in HTML is not.
  'style-src': "'self'",
  'img-src': "'self'",
  // The API and Socket.IO. 'self' covers ws:/wss: too; on browsers where it does not (iOS before
  // 15.4) Socket.IO stays on HTTP polling, which it starts with anyway.
  'connect-src': "'self'",
  'object-src': "'none'",
  'base-uri': "'none'",
  'form-action': "'self'",
  // Nobody can show the site inside their own page.
  'frame-ancestors': "'none'",
};

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': Object.entries(CSP)
    .map(([directive, source]) => `${directive} ${source}`)
    .join('; '),
  // Trust the Content-Type we send, do not guess it from the content.
  'X-Content-Type-Options': 'nosniff',
  // The address holds the room code: do not tell it to other sites.
  'Referrer-Policy': 'no-referrer',
  // The game needs none of these, so no script may ask for them.
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  // A page that opened ours in a new window can't reach into it.
  'Cross-Origin-Opener-Policy': 'same-origin',
};

/** Puts the headers on a response; a later writeHead() keeps them. */
export function setSecurityHeaders(res: ServerResponse): void {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
}
