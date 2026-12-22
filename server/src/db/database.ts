// SQLite through Node's built-in `node:sqlite`: no extra dependency, no native build.
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS, type Migration } from './migrations.js';

export type Database = DatabaseSync;

/**
 * Opens (or creates) the database file and brings its schema up to date.
 * `:memory:` gives a throwaway database for tests.
 */
export function openDatabase(path: string, migrations: readonly Migration[] = MIGRATIONS): Database {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  // WAL: readers don't wait for a writer, and a crash mid-write can't corrupt the file.
  db.exec('PRAGMA journal_mode = WAL');
  // SQLite ignores FOREIGN KEY rules unless asked to check them.
  db.exec('PRAGMA foreign_keys = ON');
  // If the file is busy (e.g. a backup is reading it), wait up to 5 s instead of failing at once.
  db.exec('PRAGMA busy_timeout = 5000');
  migrate(db, migrations);
  return db;
}

/** The last migration this database has applied (0 for a new one). */
export function schemaVersion(db: Database): number {
  const row = db.prepare('PRAGMA user_version').get() as { user_version: number };
  return row.user_version;
}

/**
 * Applies the migrations the database hasn't seen yet, in order.
 * Each one runs in a transaction together with the version bump:
 * if it fails, the database stays exactly as it was and the server refuses to start.
 */
/** Runs `work` in one transaction: all of it is written, or (if it throws) none of it. */
export function transaction<T>(db: Database, work: () => T): T {
  db.exec('BEGIN');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function migrate(db: Database, migrations: readonly Migration[] = MIGRATIONS): void {
  migrations.forEach((m, i) => {
    if (m.version !== i + 1) {
      throw new Error(`Migration "${m.name}" has version ${m.version}, expected ${i + 1}`);
    }
  });
  const current = schemaVersion(db);
  if (current > migrations.length) {
    // Happens after a rollback to an older image. Migrations only add things,
    // so older code still works with the newer schema: don't refuse to start
    // (index.ts logs a warning).
    return;
  }
  for (const m of migrations.slice(current)) {
    try {
      transaction(db, () => {
        db.exec(m.sql);
        db.exec(`PRAGMA user_version = ${m.version}`);
      });
    } catch (error) {
      throw new Error(`Migration ${m.version} "${m.name}" failed: ${(error as Error).message}`, { cause: error });
    }
  }
}

/** For /health: can we still read from the database? */
export function isDatabaseOk(db: Database): boolean {
  try {
    return (db.prepare('SELECT 1 AS ok').get() as { ok: number }).ok === 1;
  } catch {
    return false;
  }
}
