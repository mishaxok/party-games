import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { Server } from 'socket.io';
import { createCompanyStore, type CompanyStore } from './companies/store.js';
import { registerRooms } from './core/socket.js';
import { isDatabaseOk, type Database } from './db/database.js';
import { addressOf, createGuard, type Guard, type Limits } from './guard.js';
import { silentLogger, type Logger } from './logger.js';
import { createMetrics, type Metrics } from './metrics.js';
import { createPacksApi, type PacksApi } from './packs/http.js';
import { createPackStore, type PackStore } from './packs/store.js';
import { createPhotosApi, type PhotosApi } from './photos/http.js';
import { setSecurityHeaders } from './securityHeaders.js';
import { itemTranslator, type SpyCatalog } from './games/spy/content.js';
import { spyGame } from './games/spy/definition.js';
import type { WhoContents } from './games/who/content.js';
import { whoGame } from './games/who/definition.js';
import { createStatsApi, type StatsApi } from './stats/http.js';
import { createStatsQueries } from './stats/queries.js';
import { createStatsStore, type StatsStore } from './stats/store.js';
import { createWhoStatsQueries } from './stats/whoQueries.js';
import { createTripStore } from './stats/whoStore.js';
import { serveStatic } from './static.js';

export interface AppOptions {
  /** Open, migrated database (see db/database.ts). */
  db: Database;
  /** Locations of the "Spy" game (built from the location packs, see games/spy/content.ts). */
  spyCatalog: SpyCatalog;
  /** The questions of "Кто из нас?" (games/who/content.ts). Without them there is no such game. */
  whoContents?: WhoContents;
  /** Folder with the built frontend (web/dist). Without it only the API works. */
  staticDir?: string;
  /** Tests only: how long an offline player keeps their place. */
  reconnectGraceMs?: number;
  /** Where events and errors go (logger.ts); silent if not given. */
  log?: Logger;
  /** Packs for /api/packs; by default players' packs in `db`, no built-in ones. */
  packs?: PackStore;
  /** Pinned rooms of "Spy"; by default the "companies" table of `db`. */
  companies?: CompanyStore;
  /** Statistics of companies; by default the tables of `db`. */
  stats?: StatsStore;
  /** Counters for /metrics (internal.ts); a fresh set if not given. */
  metrics?: Metrics;
  /** Tests only: other limits than the usual ones (guard.ts). */
  limits?: Partial<Limits>;
}

async function handleHttp(
  req: IncomingMessage,
  res: ServerResponse,
  options: AppOptions,
  packsApi: PacksApi,
  statsApi: StatsApi,
  photosApi: PhotosApi,
  guard: Guard,
): Promise<void> {
  // Liveness probe for the Docker healthcheck and Uptime Kuma: 503 if the database is gone.
  // Public, so it says nothing about rooms: that is on the internal port (internal.ts).
  if (req.method === 'GET' && req.url === '/health') {
    const db = isDatabaseOk(options.db);
    res.writeHead(db ? 200 : 503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: db, db }));
    return;
  }

  if (req.url?.startsWith('/api/')) {
    const waitMs = guard.apiWait(addressOf(req.headers, req.socket.remoteAddress));
    if (waitMs > 0) {
      const retryAfter = Math.ceil(waitMs / 1000);
      res.writeHead(429, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Retry-After': retryAfter });
      res.end(JSON.stringify({ error: 'RATE_LIMITED', retryAfter }));
      return;
    }
  }

  if (await packsApi.handle(req, res)) return;
  if (statsApi.handle(req, res)) return;
  if (await photosApi.handle(req, res)) return;

  if (options.staticDir && (await serveStatic(req, res, options.staticDir))) return;

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
}

/** Builds the HTTP + Socket.IO server without starting to listen. */
export function createApp(options: AppOptions) {
  const log = options.log ?? silentLogger;
  const packs = options.packs ?? createPackStore(options.db, []);
  const metrics = options.metrics ?? createMetrics();
  const guard = createGuard({ log, metrics, limits: options.limits });
  const packsApi = createPacksApi(packs, log, { report: guard.report });
  const companies = options.companies ?? createCompanyStore(options.db);
  const statsApi = createStatsApi(companies, createStatsQueries(options.db), createWhoStatsQueries(options.db), itemTranslator(options.spyCatalog), log, guard);
  const httpServer = createServer((req, res) => {
    setSecurityHeaders(res); // on every answer: pages, the API, errors
    handleHttp(req, res, options, packsApi, statsApi, photosApi, guard).catch((error: unknown) => {
      // The path only, without the query string: it could carry anything.
      log.error({ err: error, path: req.url?.split('?')[0] }, 'HTTP handler failed');
      metrics.error('http_handler');
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });

  // One Socket.IO server for the whole platform; all games play in one namespace.
  const io = new Server(httpServer, {
    // The longest real message is a room's settings, about 2 KB, or a drawing, up to 12 KB; the default would be 1 MB.
    maxHttpBufferSize: 32 * 1024,
    // Asked once per connection, before anything is kept for it.
    allowRequest: (req, answer) => answer(null, guard.mayConnect(addressOf(req.headers, req.socket.remoteAddress))),
  });
  io.engine.on('connection', (connection: { request: IncomingMessage; once(event: 'close', listener: () => void): void }) => {
    const address = addressOf(connection.request.headers, connection.request.socket.remoteAddress);
    guard.connected(address);
    connection.once('close', () => guard.disconnected(address));
  });
  const spy = spyGame(options.spyCatalog, { stats: options.stats ?? createStatsStore(options.db), metrics });
  const rooms = registerRooms(io, options.whoContents ? [spy, whoGame(options.whoContents, { metrics, trips: createTripStore(options.db) })] : [spy], spy.info.id, companies, {
    reconnectGraceMs: options.reconnectGraceMs,
    log,
    packs,
    metrics,
    guard,
  });

  // The server doesn't listen yet, so no request can come before it.
  const photosApi = createPhotosApi(rooms, { report: guard.report });

  // `rooms` and `metrics`: numbers for the internal port (internal.ts).
  return { httpServer, io, rooms, metrics };
}
