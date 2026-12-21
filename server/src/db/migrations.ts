/**
 * The database schema, step by step. The schema changes ONLY by adding a new
 * migration at the end of this list: never edit or reorder one that has shipped,
 * because servers that already ran it will not run it again.
 *
 * `version` must go 1, 2, 3… without gaps; the database remembers the last one
 * it applied (PRAGMA user_version).
 *
 * Migrations only ADD (tables, columns, indexes): then an older image still works
 * with a newer database, and a rollback (scripts/deploy.sh) is safe.
 */
export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'meta',
    // A tiny first table: when this database was created.
    sql: `
      CREATE TABLE meta (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
      ) STRICT;
      INSERT INTO meta (key, value) VALUES ('created_at', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));
    `,
  },
  {
    version: 2,
    name: 'packs',
    // Players' own packs (built-in ones live in content/packs). Whole packs are read and written
    // at once, so the items are one JSON column, checked by the shared schema before saving.
    // No owner table: the owner is whoever holds the token; only its SHA-256 is stored.
    sql: `
      CREATE TABLE packs (
        id               TEXT PRIMARY KEY,
        owner_token_hash TEXT NOT NULL,
        type             TEXT NOT NULL CHECK (type IN ('locations', 'words')),
        title            TEXT NOT NULL,
        lang             TEXT NOT NULL,
        items            TEXT NOT NULL CHECK (json_valid(items)),
        created_at       TEXT NOT NULL,
        updated_at       TEXT NOT NULL
      ) STRICT;
      CREATE INDEX packs_by_owner ON packs (owner_token_hash, created_at);
    `,
  },
  {
    version: 3,
    name: 'companies',
    // A company is a pinned room of "Spy": its code is permanent, so friends always come back to
    // it (and later its rounds are counted). The room itself lives in memory while someone is in it.
    // The owner is whoever holds the token; only its SHA-256 is stored, as for packs.
    sql: `
      CREATE TABLE companies (
        code             TEXT PRIMARY KEY,
        name             TEXT NOT NULL,
        owner_token_hash TEXT NOT NULL,
        created_at       TEXT NOT NULL
      ) STRICT;
      CREATE INDEX companies_by_owner ON companies (owner_token_hash, created_at);
    `,
  },
];
