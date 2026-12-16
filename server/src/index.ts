import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { openDatabase, schemaVersion } from './db/database.js';
import { loadLocationCatalog } from './spy/content.js';

const PORT = Number(process.env.PORT ?? 3000);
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

const { httpServer, io } = createApp({
  db,
  spyCatalog: loadLocationCatalog(`${CONTENT_DIR}/spy/locations.ru.json`),
  staticDir: STATIC_DIR,
});

httpServer.listen(PORT, () => {
  // No host given: Node listens on all interfaces (IPv4 + IPv6), not just localhost.
  console.log(`Server listening on port ${PORT} (all interfaces)`);
});

// `docker stop` sends SIGTERM: close connections and exit right away
// instead of being killed after a 10 s timeout.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    console.log(`${signal} received, shutting down`);
    void io.close(() => {
      db.close();
      process.exit(0);
    });
  });
}
