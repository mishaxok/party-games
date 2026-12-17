import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { openDatabase, schemaVersion } from './db/database.js';
import { createInternalServer } from './internal.js';
import { loadLocationCatalog } from './spy/content.js';

const PORT = Number(process.env.PORT ?? 3000);
// Not published through Cloudflare: /status for scripts/deploy.sh (and /metrics later).
const INTERNAL_PORT = Number(process.env.INTERNAL_PORT ?? 9300);
// server/dist/index.js (or server/src/index.ts) -> ../../web/dist
const STATIC_DIR =
  process.env.STATIC_DIR ?? fileURLToPath(new URL('../../web/dist', import.meta.url));

// Same layout in the repo and in the Docker image: <root>/content/spy/...
const CONTENT_DIR =
  process.env.CONTENT_DIR ?? fileURLToPath(new URL('../../content', import.meta.url));

// SQLite file: data/party.db in the repo, /app/data/party.db on the Docker volume.
// A broken database or a failed migration stops the server right here, before it serves anyone.
const DB_PATH = process.env.DB_PATH ?? fileURLToPath(new URL('../../data/party.db', import.meta.url));
const db = openDatabase(DB_PATH);
console.log(`Database ${DB_PATH} at schema version ${schemaVersion(db)}`);

const { httpServer, io, spy } = createApp({
  db,
  spyCatalog: loadLocationCatalog(`${CONTENT_DIR}/spy/locations.ru.json`),
  staticDir: STATIC_DIR,
});

httpServer.listen(PORT, () => {
  // No host given: Node listens on all interfaces (IPv4 + IPv6), not just localhost.
  console.log(`Server listening on port ${PORT} (all interfaces)`);
});

const internalServer = createInternalServer(spy);
internalServer.listen(INTERNAL_PORT, () => {
  console.log(`Internal status on port ${INTERNAL_PORT}`);
});

// How long players get to see "the server is updating" before the connection drops.
const SHUTDOWN_NOTICE_MS = Number(process.env.SHUTDOWN_NOTICE_MS ?? 2000);

// `docker stop` sends SIGTERM and kills the process 10 s later: warn the phones,
// give the message a moment to arrive, then close everything and exit.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    const online = spy.playersOnline();
    console.log(`${signal} received, shutting down (${online} player(s) online)`);
    spy.announceRestart();
    internalServer.close();
    // Nobody to warn (e.g. `npm run dev` reloading): don't wait.
    setTimeout(
      () =>
        void io.close(() => {
          db.close();
          process.exit(0);
        }),
      online > 0 ? SHUTDOWN_NOTICE_MS : 0,
    );
  });
}
