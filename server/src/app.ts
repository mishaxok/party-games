import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { Server } from 'socket.io';
import { isDatabaseOk, type Database } from './db/database.js';
import type { LocationCatalog } from './spy/content.js';
import { registerSpy, type SpyStats } from './spy/socket.js';
import { serveStatic } from './static.js';

export interface AppOptions {
  /** Open, migrated database (see db/database.ts). */
  db: Database;
  /** Locations of the "Spy" game (content/spy/locations.ru.json). */
  spyCatalog: LocationCatalog;
  /** Folder with the built frontend (web/dist). Without it only the API works. */
  staticDir?: string;
  /** Tests only: how long an offline player keeps their place. */
  reconnectGraceMs?: number;
}

async function handleHttp(
  req: IncomingMessage,
  res: ServerResponse,
  options: AppOptions,
  spy: SpyStats,
): Promise<void> {
  // Liveness probe for the Docker healthcheck and Uptime Kuma: 503 if the database is gone.
  // `rooms` lets scripts/deploy.sh wait until nobody is playing (a restart wipes rooms);
  // it moves to the internal port in stage 4 ("Internal port", #11).
  if (req.method === 'GET' && req.url === '/health') {
    const db = isDatabaseOk(options.db);
    res.writeHead(db ? 200 : 503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: db, db, rooms: spy.rooms() }));
    return;
  }

  // Only one game so far: the site root leads straight to it.
  if (req.url === '/') {
    res.writeHead(302, { Location: '/spy' });
    res.end();
    return;
  }

  if (options.staticDir && (await serveStatic(req, res, options.staticDir))) return;

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
}

/** Builds the HTTP + Socket.IO server without starting to listen. */
export function createApp(options: AppOptions) {
  const httpServer = createServer((req, res) => {
    handleHttp(req, res, options, spy).catch((error: unknown) => {
      console.error('HTTP handler failed', error);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });

  // One Socket.IO server for the whole platform; every game gets its own namespace.
  const io = new Server(httpServer);
  const spy = registerSpy(io, options.spyCatalog, { reconnectGraceMs: options.reconnectGraceMs });

  return { httpServer, io };
}
