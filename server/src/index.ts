import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { openDatabase, schemaVersion } from './db/database.js';
import { MIGRATIONS } from './db/migrations.js';
import { createInternalServer } from './internal.js';
import { createLogger } from './logger.js';
import { loadBuiltinPacks } from './packs/builtin.js';
import { createPackStore } from './packs/store.js';
import { spyCatalog } from './games/spy/content.js';
import { loadWhoContents } from './games/who/content.js';

// JSON lines on stdout (docker logs); readable lines in development (`npm run dev`).
// LOG_FORMAT=json|pretty overrides; LOG_LEVEL=debug|info|warn|error (default info).
const log = createLogger({
  level: process.env.LOG_LEVEL ?? 'info',
  pretty: (process.env.LOG_FORMAT ?? (process.env.NODE_ENV === 'production' ? 'json' : 'pretty')) === 'pretty',
});

// A bug that escapes every handler: say what it was, then stop (Docker restarts the container).
process.on('uncaughtException', (error) => {
  log.fatal({ err: error }, 'uncaught exception, exiting');
  process.exit(1);
});
process.on('unhandledRejection', (reason) => {
  log.fatal({ err: reason }, 'unhandled promise rejection, exiting');
  process.exit(1);
});

const PORT = Number(process.env.PORT ?? 3000);
// Not published through Cloudflare: /status for scripts/deploy.sh, /metrics for Prometheus.
const INTERNAL_PORT = Number(process.env.INTERNAL_PORT ?? 9300);
// server/dist/index.js (or server/src/index.ts) -> ../../web/dist
const STATIC_DIR =
  process.env.STATIC_DIR ?? fileURLToPath(new URL('../../web/dist', import.meta.url));

// Same layout in the repo and in the Docker image: <root>/content/packs/..., <root>/content/who/...
const CONTENT_DIR =
  process.env.CONTENT_DIR ?? fileURLToPath(new URL('../../content', import.meta.url));

// SQLite file: data/party.db in the repo, /app/data/party.db on the Docker volume.
// A broken database or a failed migration stops the server right here, before it serves anyone.
const DB_PATH = process.env.DB_PATH ?? fileURLToPath(new URL('../../data/party.db', import.meta.url));
const db = openDatabase(DB_PATH);
const version = schemaVersion(db);
log.info({ path: DB_PATH, schemaVersion: version }, 'database ready');
if (version > MIGRATIONS.length) {
  // After a rollback to an older image: fine, migrations only add things.
  log.warn({ schemaVersion: version, codeVersion: MIGRATIONS.length }, 'database is newer than this code');
}

// Built-in packs are checked here too: a broken file stops the server before it serves anyone.
const builtinPacks = loadBuiltinPacks(`${CONTENT_DIR}/packs`);
const packs = createPackStore(db, builtinPacks.map((pack) => pack.ru));
log.info({ builtIn: builtinPacks.length }, 'packs ready');

// Checked here too: a mistake in the texts stops the server, not a game.
const whoContents = loadWhoContents(CONTENT_DIR);
log.info({ langs: Object.keys(whoContents), stops: whoContents.ru.stops.length, facts: whoContents.ru.facts.length }, 'questions ready');

const { httpServer, io, rooms, metrics } = createApp({
  db,
  packs,
  spyCatalog: spyCatalog(builtinPacks),
  whoContents,
  staticDir: STATIC_DIR,
  log,
});

httpServer.listen(PORT, () => {
  // No host given: Node listens on all interfaces (IPv4 + IPv6), not just localhost.
  log.info({ port: PORT }, 'server listening (all interfaces)');
});

const internalServer = createInternalServer(rooms, metrics);
internalServer.listen(INTERNAL_PORT, () => {
  log.info({ port: INTERNAL_PORT }, 'internal status and metrics listening');
});

// How long players get to see "the server is updating" before the connection drops.
const SHUTDOWN_NOTICE_MS = Number(process.env.SHUTDOWN_NOTICE_MS ?? 2000);

// `docker stop` sends SIGTERM and kills the process 10 s later: warn the phones,
// give the message a moment to arrive, then close everything and exit.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    const online = rooms.playersOnline();
    log.info({ signal, playersOnline: online, rooms: rooms.rooms() }, 'shutting down');
    rooms.announceRestart();
    internalServer.close();
    // Nobody to warn (e.g. `npm run dev` reloading): don't wait.
    setTimeout(
      () =>
        void io.close(() => {
          db.close();
          log.info('stopped');
          process.exit(0);
        }),
      online > 0 ? SHUTDOWN_NOTICE_MS : 0,
    );
  });
}
