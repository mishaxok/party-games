import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isDatabaseOk, migrate, openDatabase, schemaVersion, type Database } from './database.js';
import { MIGRATIONS, type Migration } from './migrations.js';

const step = (version: number, sql: string): Migration => ({ version, name: `step ${version}`, sql });

const tables = (db: Database) =>
  (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[]).map(
    (r) => r.name,
  );

describe('migrations', () => {
  let tempDir = '';
  afterEach(() => {
    if (tempDir) rmSync(tempDir, { recursive: true, force: true });
    tempDir = '';
    vi.restoreAllMocks();
  });

  it('the real list is numbered 1, 2, 3… and applies to a new database', () => {
    MIGRATIONS.forEach((m, i) => expect(m.version).toBe(i + 1));
    const db = openDatabase(':memory:');
    expect(schemaVersion(db)).toBe(MIGRATIONS.length);
    expect(db.prepare("SELECT value FROM meta WHERE key = 'created_at'").get()).toBeDefined();
  });

  it('a new database gets every migration, in order', () => {
    const db = openDatabase(':memory:', [step(1, 'CREATE TABLE a (x)'), step(2, 'CREATE TABLE b (y)')]);
    expect(schemaVersion(db)).toBe(2);
    expect(tables(db)).toEqual(['a', 'b']);
  });

  it('running again changes nothing', () => {
    const list = [step(1, 'CREATE TABLE a (x)')];
    const db = openDatabase(':memory:', list);
    expect(() => migrate(db, list)).not.toThrow(); // would fail on "table a already exists"
    expect(schemaVersion(db)).toBe(1);
  });

  it('an existing database only gets the new migrations, and keeps its data', () => {
    tempDir = mkdtempSync(join(tmpdir(), 'party-db-'));
    const file = join(tempDir, 'nested', 'party.db'); // the folder is created too
    const v1 = [step(1, 'CREATE TABLE a (x)')];
    const first = openDatabase(file, v1);
    first.prepare('INSERT INTO a VALUES (?)').run(42);
    first.close();

    const second = openDatabase(file, [...v1, step(2, 'ALTER TABLE a ADD COLUMN y')]);
    expect(schemaVersion(second)).toBe(2);
    expect(second.prepare('SELECT x, y FROM a').get()).toEqual({ x: 42, y: null });
    second.close();
  });

  it('a failing migration leaves the database exactly as it was', () => {
    const db = openDatabase(':memory:', [step(1, 'CREATE TABLE a (x)')]);
    const broken = [step(1, 'CREATE TABLE a (x)'), step(2, 'CREATE TABLE b (y); THIS IS NOT SQL')];
    expect(() => migrate(db, broken)).toThrow(/Migration 2 "step 2" failed/);
    expect(schemaVersion(db)).toBe(1);
    expect(tables(db)).toEqual(['a']); // table b from the same migration was rolled back
  });

  it('refuses a list with gaps or a wrong order', () => {
    const db = openDatabase(':memory:', []);
    expect(() => migrate(db, [step(1, 'SELECT 1'), step(3, 'SELECT 1')])).toThrow(/expected 2/);
    expect(() => migrate(db, [step(2, 'SELECT 1')])).toThrow(/expected 1/);
  });

  it('after a rollback to older code: a newer database is used as is, with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const db = openDatabase(':memory:', [step(1, 'CREATE TABLE a (x)'), step(2, 'CREATE TABLE b (y)')]);
    expect(() => migrate(db, [step(1, 'CREATE TABLE a (x)')])).not.toThrow();
    expect(schemaVersion(db)).toBe(2);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('newer than this code'));
  });

  it('switches on WAL and foreign keys for a file database', () => {
    tempDir = mkdtempSync(join(tmpdir(), 'party-db-'));
    const db = openDatabase(join(tempDir, 'party.db'));
    expect(db.prepare('PRAGMA journal_mode').get()).toEqual({ journal_mode: 'wal' });
    expect(db.prepare('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 });
    db.close();
  });
});

describe('isDatabaseOk', () => {
  it('is true for an open database and false for a closed one', () => {
    const db = openDatabase(':memory:');
    expect(isDatabaseOk(db)).toBe(true);
    db.close();
    expect(isDatabaseOk(db)).toBe(false);
  });
});
