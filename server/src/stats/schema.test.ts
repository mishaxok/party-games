import { describe, expect, it } from 'vitest';
import { createCompanyStore } from '../companies/store.js';
import { openDatabase, type Database } from '../db/database.js';
import { hashOwnerToken, newOwnerToken } from '../owner.js';
import { playerKey } from './players.js';

const TABLES = ['company_players', 'rounds', 'round_packs', 'round_players', 'votes', 'turns'] as const;

describe('playerKey: a company player is a name, case ignored', () => {
  it('the same name in any case and with extra spaces is the same player', () => {
    expect(playerKey('Миша')).toBe('миша');
    expect(playerKey('  МИША ')).toBe(playerKey('миша'));
    expect(playerKey('Анна  Мария')).toBe(playerKey('анна мария'));
    expect(playerKey('Миша')).not.toBe(playerKey('Маша'));
  });
});

/** A company with three players and one finished round, the way the game writes it. */
function companyWithRound(db: Database, code: string, ownerToken = newOwnerToken()) {
  createCompanyStore(db).create(ownerToken, code, `Компания ${code}`);
  const player = db.prepare(
    'INSERT INTO company_players (company_code, name, name_key) VALUES (?, ?, ?) RETURNING id',
  );
  const add = (name: string) => (player.get(code, name, playerKey(name)) as { id: number }).id;
  const misha = add('Миша');
  const anya = add('Аня');
  const oleg = add('Олег');
  const { id: round } = db
    .prepare(
      `INSERT INTO rounds (company_code, mode, difficulty, online, item, category, spy_id,
                           started_at, ended_at, duration_ms, winner, outcome, spy_guess)
       VALUES (?, 'locations', 'normal', 0, 'Вокзал', 'Город', ?,
               '2026-12-21T20:00:00Z', '2026-12-21T20:06:30Z', 390000, 'civilians', 'spy-missed', 'Пляж')
       RETURNING id`,
    )
    .get(code, oleg) as { id: number };
  db.prepare("INSERT INTO round_packs VALUES (?, 'city', 'Город')").run(round);
  db.prepare("INSERT INTO round_players VALUES (?, ?, 'Кассир'), (?, ?, 'Носильщик'), (?, ?, NULL)").run(
    round, misha, round, anya, round, oleg,
  );
  db.prepare('INSERT INTO votes VALUES (?, ?, ?), (?, ?, ?)').run(round, misha, oleg, round, anya, oleg);
  db.prepare('INSERT INTO turns VALUES (?, 1, ?, ?, 15000), (?, 2, ?, ?, 42000)').run(
    round, misha, anya, round, anya, oleg,
  );
  return { round, misha, anya, oleg, ownerToken };
}

const count = (db: Database, table: string) => (db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;

describe('round statistics schema (migration 4)', () => {
  it('takes a whole finished round', () => {
    const db = openDatabase(':memory:');
    companyWithRound(db, 'ABCD');
    expect(TABLES.map((t) => count(db, t))).toEqual([3, 1, 1, 3, 2, 2]);
  });

  it('one row per name in a company, case ignored; other companies have their own', () => {
    const db = openDatabase(':memory:');
    companyWithRound(db, 'ABCD');
    companyWithRound(db, 'WXYZ'); // the same names, another company: fine
    const again = db.prepare('INSERT INTO company_players (company_code, name, name_key) VALUES (?, ?, ?)');
    expect(() => again.run('ABCD', 'МИША', playerKey('МИША'))).toThrow(/UNIQUE/);
  });

  it('refuses rows that make no sense', () => {
    const db = openDatabase(':memory:');
    const { round, misha, oleg } = companyWithRound(db, 'ABCD');
    /** A round like the one above, with one column changed. */
    const roundWith = (changes: Record<string, string | number | null>) => () => {
      const row = { ...(db.prepare('SELECT * FROM rounds WHERE id = ?').get(round) as Record<string, unknown>), ...changes };
      delete row.id;
      const columns = Object.keys(row);
      db.prepare(`INSERT INTO rounds (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`).run(
        ...(Object.values(row) as (string | number | null)[]),
      );
    };

    expect(roundWith({})).not.toThrow(); // the same round again is fine
    expect(roundWith({ mode: 'chess' })).toThrow(/CHECK/);
    expect(roundWith({ difficulty: 'insane' })).toThrow(/CHECK/);
    expect(roundWith({ winner: 'nobody' })).toThrow(/CHECK/);
    expect(roundWith({ duration_ms: -1 })).toThrow(/CHECK/);
    expect(roundWith({ spy_guess: null })).toThrow(/CHECK/); // spy-missed needs the guess
    expect(roundWith({ company_code: 'NONE' })).toThrow(/FOREIGN KEY/);
    expect(roundWith({ spy_id: 999 })).toThrow(/FOREIGN KEY/);
    expect(() => db.prepare('INSERT INTO votes VALUES (?, ?, ?)').run(round, oleg, oleg)).toThrow(/CHECK/);
    expect(() => db.prepare('INSERT INTO votes VALUES (?, ?, ?)').run(round, oleg, 999)).toThrow(/FOREIGN KEY/);
    expect(() => db.prepare('INSERT INTO votes VALUES (?, ?, ?)').run(round, misha, oleg)).toThrow(/UNIQUE/); // one vote
    expect(() => db.prepare('INSERT INTO turns VALUES (?, 3, ?, ?, 0)').run(round, misha, misha)).toThrow(/CHECK/);
  });

  it('a guess only with a guessing outcome', () => {
    const db = openDatabase(':memory:');
    const { round } = companyWithRound(db, 'ABCD');
    const set = db.prepare('UPDATE rounds SET outcome = ?, spy_guess = ? WHERE id = ?');
    expect(() => set.run('spy-caught', 'Пляж', round)).toThrow(/CHECK/);
    expect(() => set.run('spy-caught', null, round)).not.toThrow();
    expect(() => set.run('spy-guessed', 'Вокзал', round)).not.toThrow();
  });

  it('deleting a company deletes all its statistics, and nothing of other companies', () => {
    const db = openDatabase(':memory:');
    const { ownerToken } = companyWithRound(db, 'ABCD');
    companyWithRound(db, 'WXYZ');
    expect(createCompanyStore(db).remove('ABCD', hashOwnerToken(ownerToken))).toBe(true);
    expect(TABLES.map((t) => count(db, t))).toEqual([3, 1, 1, 3, 2, 2]); // only WXYZ's left
    expect(db.prepare('SELECT DISTINCT company_code FROM rounds').all()).toEqual([{ company_code: 'WXYZ' }]);
  });
});
