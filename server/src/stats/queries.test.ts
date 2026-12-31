import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MIN_SAMPLE, type RoundOutcome, type SpyMode, type Winner } from '@party/shared';
import { createCompanyStore } from '../companies/store.js';
import { openDatabase } from '../db/database.js';
import { newOwnerToken } from '../owner.js';
import { createStatsQueries } from './queries.js';
import type { RoundRecord } from './record.js';
import { createStatsStore } from './store.js';

/** Close enough for shares like 2/3. */
const about = (n: number) => expect.closeTo(n, 6);

interface Round {
  mode?: SpyMode;
  item: string;
  spy: string;
  winner: Winner;
  outcome: RoundOutcome['kind'];
  guess?: string;
  players?: string[];
  /** "Миша>Олег": Миша voted against Олег. */
  votes: string[];
  /** "Миша>Аня": Миша asked Аня. */
  turns: string[];
}

const FOUR = ['Миша', 'Аня', 'Олег', 'Вера'];
const pair = (text: string) => text.split('>') as [string, string];

function toRecord(code: string, round: Round): RoundRecord {
  return {
    companyCode: code,
    mode: round.mode ?? 'locations',
    difficulty: 'normal',
    online: false,
    item: round.item,
    category: 'Город',
    spyName: round.spy,
    startedAt: '2026-12-22T20:00:00.000Z',
    endedAt: '2026-12-22T20:08:00.000Z',
    durationMs: 480_000,
    winner: round.winner,
    outcome: round.outcome,
    spyGuess: round.guess ?? null,
    packs: [{ id: 'city', title: 'Город' }],
    players: (round.players ?? FOUR).map((name) => ({ name, role: null })),
    votes: round.votes.map(pair).map(([voterName, suspectName]) => ({ voterName, suspectName })),
    turns: round.turns.map(pair).map(([askerName, targetName], i) => ({ askerName, targetName, atMs: i * 1000 })),
  };
}

/**
 * The prepared story of the company ABCD: five rounds, four friends. Every number the tests expect
 * is counted by hand from this table (see the comments in each test).
 */
const ABCD: Round[] = [
  // R1: Олег is the spy, everyone votes for him: caught.
  { item: 'Вокзал', spy: 'Олег', winner: 'civilians', outcome: 'spy-caught',
    votes: ['Миша>Олег', 'Аня>Олег', 'Вера>Олег'], turns: ['Миша>Аня', 'Аня>Олег', 'Олег>Вера'] },
  // R2: Миша is the spy and votes with the others against Олег: a wrong accusation.
  { item: 'Вокзал', spy: 'Миша', winner: 'spy', outcome: 'wrong-accusation',
    votes: ['Аня>Олег', 'Вера>Олег', 'Миша>Олег'], turns: ['Миша>Олег', 'Олег>Аня'] },
  // R3: Аня is the spy and guesses the location.
  { item: 'Пляж', spy: 'Аня', winner: 'spy', outcome: 'spy-guessed', guess: 'Пляж',
    votes: ['Миша>Вера'], turns: ['Вера>Миша', 'Миша>Аня', 'Аня>Вера'] },
  // R4: words, Олег is the spy and guesses wrong.
  { mode: 'words', item: 'Кошка', spy: 'Олег', winner: 'civilians', outcome: 'spy-missed', guess: 'Собака',
    votes: ['Миша>Олег', 'Аня>Вера'], turns: ['Аня>Миша'] },
  // R5: without Вера; Олег is the spy, the host ends it without a decision.
  { item: 'Вокзал', spy: 'Олег', winner: 'spy', outcome: 'no-decision', players: ['Миша', 'Аня', 'Олег'],
    votes: [], turns: ['Олег>Миша', 'Миша>Аня'] },
];

/** Another company with the same names: none of it may leak into ABCD's numbers. */
const WXYZ: Round[] = [
  { item: 'Пляж', spy: 'Миша', winner: 'spy', outcome: 'no-decision', players: ['Миша', 'Аня', 'Олег'],
    votes: ['Аня>Олег', 'Олег>Аня'], turns: ['Аня>Олег', 'Олег>Аня', 'Аня>Олег'] },
];

function prepared() {
  const db = openDatabase(':memory:');
  const companies = createCompanyStore(db);
  const stats = createStatsStore(db);
  for (const [code, rounds] of [['ABCD', ABCD], ['WXYZ', WXYZ], ['EMPT', []]] as const) {
    companies.create(newOwnerToken(), code, `Компания ${code}`);
    for (const round of rounds) stats.saveRound(toRecord(code, round));
  }
  return createStatsQueries(db);
}

describe('statistics of a company, on prepared rounds', () => {
  const queries = prepared();
  const all = queries.companyStats('ABCD', 1); // every player and item, however few cases
  const ranked = queries.companyStats('ABCD'); // the page: at least MIN_SAMPLE cases

  it(`the page leaves out fewer than ${MIN_SAMPLE} cases`, () => {
    expect(MIN_SAMPLE).toBe(3); // the counts below are worked out for 3
  });

  it('1. spy wins overall: 3 of 5 rounds (R2, R3, R5)', () => {
    expect(all).toMatchObject({ rounds: 5, spyWins: 3, spyWinRate: about(0.6) });
  });

  it('2. each player as the spy', () => {
    // Олег: R1, R4, R5 → won R5 only: 1/3. Миша: R2 won. Аня: R3 won. Вера: never the spy.
    // Аня and Миша tie at 100% with 1 round: by name.
    expect(all.spies).toEqual([
      { name: 'Аня', rounds: 1, wins: 1, winRate: 1 },
      { name: 'Миша', rounds: 1, wins: 1, winRate: 1 },
      { name: 'Олег', rounds: 3, wins: 1, winRate: about(1 / 3) },
    ]);
    // One lucky round is not a record: only Олег has 3 rounds as the spy.
    expect(ranked.spies.map((s) => s.name)).toEqual(['Олег']);
  });

  it("3. who finds the spy: civilians' votes against the real spy", () => {
    // Миша: R1 Олег ✓, R3 Вера ✗, R4 Олег ✓ → 2/3 (R2 not counted: Миша was the spy).
    // Вера: R1 Олег ✓, R2 Олег ✗ → 1/2. Аня: R1 ✓, R2 ✗, R4 Вера ✗ → 1/3.
    expect(all.detectives).toEqual([
      { name: 'Миша', votes: 3, onSpy: 2, accuracy: about(2 / 3) },
      { name: 'Вера', votes: 2, onSpy: 1, accuracy: about(1 / 2) },
      { name: 'Аня', votes: 3, onSpy: 1, accuracy: about(1 / 3) },
    ]);
    expect(ranked.detectives.map((d) => d.name)).toEqual(['Миша', 'Аня']); // Вера voted twice only
  });

  it('4. who gets suspected: votes against a player per round played', () => {
    // Олег: 3 (R1) + 3 (R2) + 1 (R4) = 7 votes in 5 rounds. Вера: R3 + R4 = 2 in 4 rounds.
    // Миша and Аня: no votes against them in 5 rounds each (the LEFT JOIN keeps them, with 0).
    expect(all.suspects).toEqual([
      { name: 'Олег', rounds: 5, votesAgainst: 7, perRound: about(1.4) },
      { name: 'Вера', rounds: 4, votesAgainst: 2, perRound: about(0.5) },
      { name: 'Аня', rounds: 5, votesAgainst: 0, perRound: 0 },
      { name: 'Миша', rounds: 5, votesAgainst: 0, perRound: 0 },
    ]);
    expect(ranked.suspects).toEqual(all.suspects); // everyone played at least 3 rounds
  });

  it('5. the hardest and the easiest locations and words', () => {
    // Пляж: 1 round, the spy won. Вокзал: R1 ✗, R2 ✓, R5 ✓ → 2/3. Кошка (a word): the spy lost.
    expect(all.items).toEqual([
      { mode: 'locations', item: 'Пляж', rounds: 1, spyWins: 1, spyWinRate: 1 },
      { mode: 'locations', item: 'Вокзал', rounds: 3, spyWins: 2, spyWinRate: about(2 / 3) },
      { mode: 'words', item: 'Кошка', rounds: 1, spyWins: 0, spyWinRate: 0 },
    ]);
    expect(ranked.items.map((i) => i.item)).toEqual(['Вокзал']);
  });

  it('6. who gets asked: times and the share of all 11 questions', () => {
    // Аня: R1, R2, R3, R5 = 4. Миша: R3, R4, R5 = 3. Олег: R1, R2 = 2. Вера: R1, R3 = 2 (tie: by name).
    expect(all.asked).toEqual([
      { name: 'Аня', timesAsked: 4, share: about(4 / 11) },
      { name: 'Миша', timesAsked: 3, share: about(3 / 11) },
      { name: 'Вера', timesAsked: 2, share: about(2 / 11) },
      { name: 'Олег', timesAsked: 2, share: about(2 / 11) },
    ]);
    expect(ranked.asked).toEqual(all.asked); // counts, not shares of few cases: no minimum
  });

  it("another company's rounds count only for it", () => {
    const other = queries.companyStats('WXYZ', 1);
    expect(other).toMatchObject({ rounds: 1, spyWins: 1, spyWinRate: 1 });
    // Its turns: Аня>Олег, Олег>Аня, Аня>Олег → Олег asked twice, Аня once.
    expect(other.asked).toEqual([
      { name: 'Олег', timesAsked: 2, share: about(2 / 3) },
      { name: 'Аня', timesAsked: 1, share: about(1 / 3) },
    ]);
  });

  it('a company without rounds: zeros and empty lists, no division by zero', () => {
    expect(queries.companyStats('EMPT')).toEqual({
      rounds: 0,
      spyWins: 0,
      spyWinRate: null,
      spies: [],
      detectives: [],
      suspects: [],
      items: [],
      asked: [],
    });
  });
});

describe('docs/STATS-SQL.md', () => {
  it('explains exactly the queries the code runs, those of both games', () => {
    const squash = (sql: string) => sql.replace(/\s+/g, ' ').trim();
    const doc = readFileSync(new URL('../../../docs/STATS-SQL.md', import.meta.url), 'utf8');
    const code = ['./queries.ts', './whoQueries.ts'].map((file) => squash(readFileSync(new URL(file, import.meta.url), 'utf8'))).join('\n');
    const blocks = [...doc.matchAll(/```sql\n([\s\S]*?)```/g)].map((m) => squash(m[1]!));
    expect(blocks).toHaveLength(10);
    for (const block of blocks) expect(code, `not in the code:\n${block}`).toContain(block);
  });
});
