import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { GAMES } from '@party/shared';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

/** URL prefixes rendered by the single-page app (index.html). */
const APP_PREFIXES = [...GAMES.map((game) => game.path), '/packs'];

export function isAppRoute(pathname: string): boolean {
  if (pathname === '/') return true; // the home page
  if (path.extname(pathname) !== '') return false; // somebody looks for a file: there is no such page
  return APP_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/**
 * Cache-Control header for a served file.
 * Vite puts a content hash into every file name under /assets/
 * (e.g. /assets/index-D51oget_.js), so such a file never changes.
 */
export function cacheControlFor(urlPath: string): string {
  // Hashed assets may be cached for a year; everything else (index.html) must be
  // re-checked, so players always get the fresh app right after a deploy.
  return urlPath.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';
}

async function isFile(filePath: string): Promise<boolean> {
  try {
    return (await stat(filePath)).isFile();
  } catch {
    return false;
  }
}

async function sendFile(
  req: IncomingMessage,
  res: ServerResponse,
  filePath: string,
  urlPath: string,
): Promise<void> {
  const { size } = await stat(filePath);
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[path.extname(filePath)] ?? 'application/octet-stream',
    'Content-Length': size,
    'Cache-Control': cacheControlFor(urlPath),
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  createReadStream(filePath)
    .on('error', () => res.destroy())
    .pipe(res);
}

/**
 * Serves the built frontend from `rootDir`.
 * Returns false when the request is not ours, so the caller can answer 404.
 */
export async function serveStatic(
  req: IncomingMessage,
  res: ServerResponse,
  rootDir: string,
): Promise<boolean> {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;

  const root = path.resolve(rootDir);
  let pathname: string;
  let decoded: string;
  try {
    ({ pathname } = new URL(req.url ?? '/', 'http://localhost'));
    decoded = decodeURIComponent(pathname);
  } catch {
    return false; // not an address ("//") or malformed %-encoding
  }

  // Never let "../" escape the static folder.
  const filePath = path.join(root, decoded);
  if (!filePath.startsWith(root + path.sep)) return false;

  if (await isFile(filePath)) {
    await sendFile(req, res, filePath, pathname);
    return true;
  }

  // Client-side routes like /spy/ABCD have no file: hand out the app itself.
  const indexPath = path.join(root, 'index.html');
  if (isAppRoute(pathname) && (await isFile(indexPath))) {
    await sendFile(req, res, indexPath, '/index.html');
    return true;
  }

  return false;
}
