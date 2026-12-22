import { describe, expect, it } from 'vitest';
import { createCompanyStore } from '../companies/store.js';
import { openDatabase, type Database } from '../db/database.js';
import { newOwnerToken } from '../owner.js';
import type { RoundRecord } from './record.js';
import { createStatsStore } from './store.js';

const TABLES = ['company_players', 'rounds', 'round_packs', 'round_players', 'votes', 'turns'];

function record(changes: Partial<RoundRecord> = {}): RoundRecord {
  return {
    companyCode: 'ABCD',
    mode: 'locations',
    difficulty: 'normal',
    online: true,
    item: 'Вокзал',
    category: 'Город',
    spyName: 'Олег',
    startedAt: '2026-12-22T20:00:00.000Z',
    endedAt: '2026-12-22T20:06:30.000Z',
    durationMs: 390_000,
    winner: 'civilians',
    outcome: 'spy-missed',
    spyGuess: 'Пляж',
    packs: [{ id: 'city', title: 'Город' }],
    players: [
      { name: 'Миша', role: 'Кассир' },
      { name: 'Аня', role: 'Носильщик' },
      { name: 'Олег', role: null },
    ],
    votes: [{ voterName: 'Миша', suspectName: 'Олег' }],
    // Вера asked once and left before the end: still a player of the company.
    turns: [
      { askerName: 'Вера', targetName: 'Миша', atMs: 5_000 },
      { askerName: 'Миша', targetName: 'Аня', atMs: 15_000 },
    ],
    ...changes,
  };
}

function setup() {
  const db = openDatabase(':memory:');
  createCompanyStore(db).create(newOwnerToken(), 'ABCD', 'Пятничные');
  return { db, stats: createStatsStore(db) };
}

const rows = (db: Database, sql: string) => db.prepare(sql).all();
const counts = (db: Database) =>
  TABLES.map((t) => (db.prepare(`SELECT count(*) AS n FROM ${t}`).get() as { n: number }).n);

describe('saving a round', () => {
  it('writes the round, its packs, players, votes and turns', () => {
    const { db, stats } = setup();
    const id = stats.saveRound(record());

    expect(rows(db, 'SELECT name FROM company_players ORDER BY id')).toEqual([
      { name: 'Миша' },
      { name: 'Аня' },
      { name: 'Олег' },
      { name: 'Вера' },
    ]);
    expect(db.prepare('SELECT * FROM rounds').get()).toEqual({
      id,
      company_code: 'ABCD',
      mode: 'locations',
      difficulty: 'normal',
      online: 1,
      item: 'Вокзал',
      category: 'Город',
      spy_id: 3,
      started_at: '2026-12-22T20:00:00.000Z',
      ended_at: '2026-12-22T20:06:30.000Z',
      duration_ms: 390_000,
      winner: 'civilians',
      outcome: 'spy-missed',
      spy_guess: 'Пляж',
    });
    expect(rows(db, 'SELECT pack_id, title FROM round_packs')).toEqual([{ pack_id: 'city', title: 'Город' }]);
    // Names instead of ids, to read the test easily: a JOIN with company_players.
    expect(
      rows(db, 'SELECT p.name, r.role FROM round_players r JOIN company_players p ON p.id = r.player_id ORDER BY p.id'),
    ).toEqual([
      { name: 'Миша', role: 'Кассир' },
      { name: 'Аня', role: 'Носильщик' },
      { name: 'Олег', role: null },
    ]);
    expect(
      rows(
        db,
        `SELECT v.name AS voter, s.name AS suspect FROM votes
         JOIN company_players v ON v.id = votes.voter_id JOIN company_players s ON s.id = votes.suspect_id`,
      ),
    ).toEqual([{ voter: 'Миша', suspect: 'Олег' }]);
    expect(
      rows(
        db,
        `SELECT seq, a.name AS asker, t.name AS target, at_ms FROM turns
         JOIN company_players a ON a.id = turns.asker_id JOIN company_players t ON t.id = turns.target_id
         ORDER BY seq`,
      ),
    ).toEqual([
      { seq: 1, asker: 'Вера', target: 'Миша', at_ms: 5_000 },
      { seq: 2, asker: 'Миша', target: 'Аня', at_ms: 15_000 },
    ]);
  });

  it('the same name in another case is the same player, with the newest spelling', () => {
    const { db, stats } = setup();
    stats.saveRound(record());
    stats.saveRound(
      record({
        spyName: 'МИША',
        players: [
          { name: 'МИША', role: null },
          { name: 'аня', role: 'Кассир' },
          { name: 'Олег', role: 'Носильщик' },
        ],
        votes: [],
        turns: [],
        outcome: 'no-decision',
        winner: 'spy',
        spyGuess: null,
      }),
    );
    expect(rows(db, 'SELECT id, name FROM company_players ORDER BY id')).toEqual([
      { id: 1, name: 'МИША' },
      { id: 2, name: 'аня' },
      { id: 3, name: 'Олег' },
      { id: 4, name: 'Вера' },
    ]);
    expect(rows(db, 'SELECT spy_id FROM rounds ORDER BY id')).toEqual([{ spy_id: 3 }, { spy_id: 1 }]);
  });

  it('all or nothing: a failing round leaves no trace, not even its players', () => {
    const { db, stats } = setup();
    // The vote is the last thing written, and it is wrong: a vote for yourself.
    expect(() => stats.saveRound(record({ votes: [{ voterName: 'Миша', suspectName: 'миша' }] }))).toThrow(/CHECK/);
    expect(counts(db)).toEqual([0, 0, 0, 0, 0, 0]);
    // A company that's gone (deleted while the round was on): nothing either.
    expect(() => stats.saveRound(record({ companyCode: 'GONE' }))).toThrow(/FOREIGN KEY/);
    expect(counts(db)).toEqual([0, 0, 0, 0, 0, 0]);
    // And the store still works after that.
    stats.saveRound(record());
    expect(counts(db)).toEqual([4, 1, 1, 3, 1, 2]);
  });
});
