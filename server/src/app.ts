import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { Server } from 'socket.io';
import { createCompanyStore, type CompanyStore } from './companies/store.js';
import { isDatabaseOk, type Database } from './db/database.js';
import { silentLogger, type Logger } from './logger.js';
import { createMetrics, type Metrics } from './metrics.js';
import { createPacksApi, type PacksApi } from './packs/http.js';
import { createPackStore, type PackStore } from './packs/store.js';
import { setSecurityHeaders } from './securityHeaders.js';
import { itemTranslator, type SpyCatalog } from './spy/content.js';
import { registerSpy } from './spy/socket.js';
import { createStatsApi, type StatsApi } from './stats/http.js';
import { createStatsQueries } from './stats/queries.js';
import { createStatsStore, type StatsStore } from './stats/store.js';
import { serveStatic } from './static.js';

export interface AppOptions {
  /** Open, migrated database (see db/database.ts). */
  db: Database;
  /** Locations of the "Spy" game (built from the location packs, see spy/content.ts). */
  spyCatalog: SpyCatalog;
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
}

async function handleHttp(
  req: IncomingMessage,
  res: ServerResponse,
  options: AppOptions,
  packsApi: PacksApi,
  statsApi: StatsApi,
): Promise<void> {
  // Liveness probe for the Docker healthcheck and Uptime Kuma: 503 if the database is gone.
  // Public, so it says nothing about rooms: that is on the internal port (internal.ts).
  if (req.method === 'GET' && req.url === '/health') {
    const db = isDatabaseOk(options.db);
    res.writeHead(db ? 200 : 503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: db, db }));
    return;
  }

  if (await packsApi.handle(req, res)) return;
  if (statsApi.handle(req, res)) return;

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
  const log = options.log ?? silentLogger;
  const packs = options.packs ?? createPackStore(options.db, []);
  const packsApi = createPacksApi(packs, log);
  const companies = options.companies ?? createCompanyStore(options.db);
  const statsApi = createStatsApi(companies, createStatsQueries(options.db), itemTranslator(options.spyCatalog), log);
  const metrics = options.metrics ?? createMetrics();
  const httpServer = createServer((req, res) => {
    setSecurityHeaders(res); // on every answer: pages, the API, errors
    handleHttp(req, res, options, packsApi, statsApi).catch((error: unknown) => {
      // The path only, without the query string: it could carry anything.
      log.error({ err: error, path: req.url?.split('?')[0] }, 'HTTP handler failed');
      metrics.error('http_handler');
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });

  // One Socket.IO server for the whole platform; every game gets its own namespace.
  const io = new Server(httpServer);
  const spy = registerSpy(io, options.spyCatalog, companies, {
    reconnectGraceMs: options.reconnectGraceMs,
    log,
    packs,
    stats: options.stats ?? createStatsStore(options.db),
    metrics,
  });

  // `spy` and `metrics`: numbers for the internal port (internal.ts).
  return { httpServer, io, spy, metrics };
}
