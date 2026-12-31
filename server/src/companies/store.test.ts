import { describe, expect, it } from 'vitest';
import { MAX_COMPANIES_PER_OWNER, type RoomSettings } from '@party/shared';
import { migrate, openDatabase, type Database } from '../db/database.js';
import { MIGRATIONS } from '../db/migrations.js';
import { hashOwnerToken, newOwnerToken } from '../owner.js';
import { createCompanyStore } from './store.js';

const NOW = '2026-12-21T20:00:00.000Z';

function store() {
  const db = openDatabase(':memory:');
  return { db, companies: createCompanyStore(db, () => NOW) };
}

describe('company store', () => {
  it('pins a code with a name and finds it again', () => {
    const { companies } = store();
    const token = newOwnerToken();
    expect(companies.get('ABCD')).toBeUndefined();

    const created = companies.create(token, 'ABCD', 'Пятничные');
    expect(created).toEqual({
      ok: true,
      company: {
        code: 'ABCD',
        name: 'Пятничные',
        ownerTokenHash: hashOwnerToken(token),
        createdAt: NOW,
        lastGame: null,
      },
    });
    expect(companies.get('ABCD')).toEqual(created.ok && created.company);
  });

  it("remembers the room's settings, and gives back whatever is stored without trusting it", () => {
    const { db, companies } = store();
    companies.create(newOwnerToken(), 'ABCD', 'Пятничные');
    companies.create(newOwnerToken(), 'EFGH', 'Другие');
    const settings: RoomSettings = {
      mode: 'words',
      difficulty: 'hard',
      online: true,
      roundMinutes: 6,
      locationSetIds: ['classic'],
      wordSetIds: ['food', 'animals'],
    };
    companies.saveSettings('ABCD', 'spy', settings);
    expect(companies.settingsOf('ABCD', 'spy')).toEqual(settings);
    expect(companies.settingsOf('EFGH', 'spy')).toBeNull();

    companies.saveSettings('ABCD', 'spy', { ...settings, mode: 'locations' });
    expect(companies.settingsOf('ABCD', 'spy')).toEqual({ ...settings, mode: 'locations' });

    // Broken JSON (written by hand, or by who knows what): read as nothing, not an error.
    db.prepare("UPDATE companies SET settings = '{oops' WHERE code = 'ABCD'").run();
    expect(companies.settingsOf('ABCD', 'spy')).toBeNull();
    // A company that is gone: nothing to update, nothing breaks.
    expect(() => companies.saveSettings('ZZZZ', 'spy', settings)).not.toThrow();
    expect(() => companies.saveSettings('ZZZZ', 'who', settings)).not.toThrow();
    expect(companies.settingsOf('ZZZZ', 'who')).toBeNull();
  });

  it('what a game keeps: next to its settings, not touched by them', () => {
    const { db, companies } = store();
    companies.create(newOwnerToken(), 'ABCD', 'Пятничные');
    expect(companies.memoryOf('ABCD', 'who')).toBeNull();
    companies.saveSettings('ABCD', 'who', { pace: 'fast' });
    expect(companies.memoryOf('ABCD', 'who')).toBeNull();
    companies.saveMemory('ABCD', 'who', { seenCards: ['vote_1'] });
    companies.saveSettings('ABCD', 'who', { pace: 'calm' });
    expect(companies.memoryOf('ABCD', 'who')).toEqual({ seenCards: ['vote_1'] });
    expect(companies.settingsOf('ABCD', 'who')).toEqual({ pace: 'calm' });
    expect(() => companies.saveMemory('ZZZZ', 'who', {})).not.toThrow(); // deleted meanwhile
    db.prepare("UPDATE company_games SET memory = '{oops'").run();
    expect(companies.memoryOf('ABCD', 'who')).toBeNull();
  });

  it('keeps the last game, and the settings of every game apart', () => {
    const { db, companies } = store();
    const owner = newOwnerToken();
    companies.create(owner, 'ABCD', 'Пятничные');
    companies.saveSettings('ABCD', 'spy', { roundMinutes: 6 });
    expect(companies.get('ABCD')?.lastGame).toBe('spy');
    companies.saveSettings('ABCD', 'who', { pace: 'fast' });
    companies.saveSettings('ABCD', 'who', { pace: 'calm' });
    expect(companies.get('ABCD')?.lastGame).toBe('who');
    expect(companies.settingsOf('ABCD', 'spy')).toEqual({ roundMinutes: 6 });
    expect(companies.settingsOf('ABCD', 'who')).toEqual({ pace: 'calm' });
    expect(companies.settingsOf('ABCD', 'chess')).toBeNull();

    expect(companies.remove('ABCD', hashOwnerToken(owner))).toBe(true);
    expect(db.prepare('SELECT * FROM company_games').all()).toEqual([]);
  });

  it('a company from before version 7 keeps its settings, and an older image still finds them', () => {
    const db = openDatabase(':memory:', MIGRATIONS.slice(0, 6));
    db.prepare("INSERT INTO companies VALUES ('ABCD', 'Старые', 'hash', ?, ?)").run(NOW, '{"roundMinutes":6}');
    migrate(db);
    const companies = createCompanyStore(db, () => NOW);
    expect(companies.get('ABCD')?.lastGame).toBeNull();
    expect(companies.settingsOf('ABCD', 'spy')).toEqual({ roundMinutes: 6 });
    companies.saveSettings('ABCD', 'spy', { roundMinutes: 8 });
    companies.saveSettings('ABCD', 'who', { pace: 'fast' });
    expect(db.prepare('SELECT settings FROM companies').get()).toEqual({ settings: '{"roundMinutes":8}' });
  });

  it('keeps only a hash of the owner token', () => {
    const { db, companies } = store();
    const token = newOwnerToken();
    companies.create(token, 'ABCD', 'Пятничные');
    const row = db.prepare('SELECT * FROM companies').get() as Record<string, unknown>;
    expect(JSON.stringify(row)).not.toContain(token);
    expect(row.owner_token_hash).toBe(hashOwnerToken(token));
  });

  it('never pins the same code twice', () => {
    const { companies } = store();
    companies.create(newOwnerToken(), 'ABCD', 'Первые');
    expect(companies.create(newOwnerToken(), 'ABCD', 'Вторые')).toEqual({ ok: false, error: 'CODE_TAKEN' });
    expect(companies.get('ABCD')?.name).toBe('Первые');
  });

  it(`allows ${MAX_COMPANIES_PER_OWNER} companies per owner`, () => {
    const { companies } = store();
    const token = newOwnerToken();
    for (let i = 0; i < MAX_COMPANIES_PER_OWNER; i++) {
      expect(companies.create(token, `AAA${'BCDEFGHJKLMN'[i]}`, `Компания ${i}`).ok).toBe(true);
    }
    expect(companies.create(token, 'ZZZZ', 'Лишняя')).toEqual({ ok: false, error: 'TOO_MANY_COMPANIES' });
    expect(companies.create(newOwnerToken(), 'ZZZZ', 'Чужая').ok).toBe(true); // others still can
  });
});

describe('deleting a company', () => {
  it('only its owner deletes it, and its code is free again', () => {
    const { companies } = store();
    const token = newOwnerToken();
    companies.create(token, 'ABCD', 'Пятничные');
    expect(companies.remove('ABCD', hashOwnerToken(newOwnerToken()))).toBe(false);
    expect(companies.get('ABCD')).toBeDefined();
    expect(companies.remove('ABCD', hashOwnerToken(token))).toBe(true);
    expect(companies.get('ABCD')).toBeUndefined();
    expect(companies.remove('ABCD', hashOwnerToken(token))).toBe(false); // nothing left
    expect(companies.create(newOwnerToken(), 'ABCD', 'Новые').ok).toBe(true);
  });

  it('takes everything recorded about it along (ON DELETE CASCADE), and nothing of others', () => {
    // The shape the statistics tables follow: company → rounds → votes and turns.
    const db = openDatabase(':memory:', [
      ...MIGRATIONS,
      {
        version: MIGRATIONS.length + 1,
        name: 'test: statistics',
        sql: `
          CREATE TABLE t_rounds (
            id INTEGER PRIMARY KEY,
            company_code TEXT NOT NULL REFERENCES companies (code) ON DELETE CASCADE
          );
          CREATE TABLE t_votes (round_id INTEGER NOT NULL REFERENCES t_rounds (id) ON DELETE CASCADE);
          CREATE TABLE t_turns (round_id INTEGER NOT NULL REFERENCES t_rounds (id) ON DELETE CASCADE);
        `,
      },
    ]);
    const companies = createCompanyStore(db, () => NOW);
    const owner = newOwnerToken();
    companies.create(owner, 'ABCD', 'Пятничные');
    companies.create(newOwnerToken(), 'WXYZ', 'Другие');
    for (const [id, code] of [[1, 'ABCD'], [2, 'ABCD'], [3, 'WXYZ']] as const) {
      db.prepare('INSERT INTO t_rounds VALUES (?, ?)').run(id, code);
      db.prepare('INSERT INTO t_votes VALUES (?)').run(id);
      db.prepare('INSERT INTO t_turns VALUES (?)').run(id);
    }

    expect(companies.remove('ABCD', hashOwnerToken(owner))).toBe(true);
    const ids = (table: string) => db.prepare(`SELECT * FROM ${table}`).all().map((row) => Object.values(row)[0]);
    expect(ids('t_rounds')).toEqual([3]);
    expect(ids('t_votes')).toEqual([3]);
    expect(ids('t_turns')).toEqual([3]);
  });
});

describe('the real schema', () => {
  /** Every table and the foreign keys it has (PRAGMA foreign_key_list). */
  function foreignKeys(db: Database) {
    const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all() as { name: string }[];
    return tables.flatMap(({ name }) =>
      (db.prepare(`PRAGMA foreign_key_list(${name})`).all() as { table: string; on_delete: string }[]).map(
        (fk) => ({ from: name, to: fk.table, onDelete: fk.on_delete }),
      ),
    );
  }

  it("deletes everything that hangs off a company together with it (no orphans, no blocked delete)", () => {
    const keys = foreignKeys(openDatabase(':memory:'));
    // Tables that belong to a company: they point at companies, or at a table that does.
    const belongs = new Set(['companies']);
    for (let grew = true; grew; ) {
      grew = false;
      for (const key of keys) {
        if (belongs.has(key.to) && !belongs.has(key.from)) {
          belongs.add(key.from);
          grew = true;
        }
      }
    }
    for (const key of keys.filter((k) => belongs.has(k.to))) {
      expect(key.onDelete, `${key.from} → ${key.to} must be ON DELETE CASCADE`).toBe('CASCADE');
    }
  });
});
