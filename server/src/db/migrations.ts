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
    // A tiny first table: when this database was created. Real tables come with packs (stage 5).
    sql: `
      CREATE TABLE meta (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
      ) STRICT;
      INSERT INTO meta (key, value) VALUES ('created_at', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));
    `,
  },
];
