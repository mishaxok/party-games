// The statistics of "Кто из нас?": the tables of migration 9, writing and counting.
import { describe, expect, it } from 'vitest';
import { MIN_SAMPLE, type WhoTitle } from '@party/shared';
import { createCompanyStore } from '../companies/store.js';
import { openDatabase, type Database } from '../db/database.js';
import type { TripRecord } from '../games/who/record.js';
import { hashOwnerToken, newOwnerToken } from '../owner.js';
import { createWhoStatsQueries } from './whoQueries.js';
import { createTripStore } from './whoStore.js';

type Pair = [guesser: string, about: string, guesses: number, guessed: number];

const trip = (companyCode: string, titles: Record<string, WhoTitle | null>, pairs: Pair[], early = false): TripRecord => ({
  companyCode,
  program: 'trip',
  early,
  cards: 10,
  endedAt: '2027-01-01T20:00:00.000Z',
  players: Object.entries(titles).map(([name, title]) => ({ name, title })),
  guesses: pairs.map(([guesserName, aboutName, guesses, guessed]) => ({ guesserName, aboutName, guesses, guessed })),
});

// The story told in docs/STATS-SQL.md.
const TRIPS = [
  trip('ABCD', { Миша: 'telepath', Аня: 'liar', Олег: 'company' }, [['Миша', 'Аня', 2, 2], ['Аня', 'Миша', 2, 1], ['Олег', 'Аня', 3, 1]]),
  trip('ABCD', { миша: 'telepath', Аня: 'star' }, [['миша', 'Аня', 2, 1], ['Аня', 'миша', 2, 2]]),
  trip('ABCD', { Миша: null, Аня: null }, [['Миша', 'Олег', 2, 2]], true),
];
const TABLES = ['company_players', 'who_trips', 'who_trip_players', 'who_guesses'];
const counts = (db: Database) => TABLES.map((t) => (db.prepare(`SELECT count(*) AS n FROM ${t}`).get() as { n: number }).n);

function prepared() {
  const db = openDatabase(':memory:');
  const owner = newOwnerToken();
  const companies = createCompanyStore(db);
  for (const code of ['ABCD', 'WXYZ', 'EMPT']) companies.create(owner, code, code);
  const store = createTripStore(db);
  for (const record of TRIPS) store.saveTrip(record);
  store.saveTrip(trip('WXYZ', { Миша: 'novelist' }, []));
  return { db, store, companies, owner, stats: (code: string, min?: number) => createWhoStatsQueries(db).companyStats(code, min) };
}

describe('the trips of a company', () => {
  it('titles of all time, the most titled first', () => {
    const { trips, players } = prepared().stats('ABCD');
    expect(trips).toBe(3);
    // Миша and Аня: 2 titles in 3 trips each (by name); the trip cut short gave none.
    expect(players).toEqual([
      { name: 'Аня', trips: 3, titles: [{ title: 'liar', times: 1 }, { title: 'star', times: 1 }] },
      { name: 'Миша', trips: 3, titles: [{ title: 'telepath', times: 2 }] },
      { name: 'Олег', trips: 1, titles: [{ title: 'company', times: 1 }] },
    ]);
  });

  it(`who knows whom, from ${MIN_SAMPLE} guesses`, () => {
    const { stats } = prepared();
    // Миша about Аня: 2 of 2 and 1 of 2; Аня about Миша: 1 of 2 and 2 of 2; a tie, by name. Олег: 1 of 3.
    expect(stats('ABCD').knowing).toEqual([
      { name: 'Аня', about: 'Миша', guesses: 4, guessed: 3, accuracy: 0.75 },
      { name: 'Миша', about: 'Аня', guesses: 4, guessed: 3, accuracy: 0.75 },
      { name: 'Олег', about: 'Аня', guesses: 3, guessed: 1, accuracy: expect.closeTo(1 / 3) as number },
    ]);
    // Two lucky guesses don't make the list, but they are there.
    expect(stats('ABCD', 1).knowing[0]).toEqual({ name: 'Миша', about: 'Олег', guesses: 2, guessed: 2, accuracy: 1 });
  });

  it('other companies have their own; none yet: empty lists', () => {
    const { stats } = prepared();
    expect(stats('WXYZ')).toEqual({ trips: 1, players: [{ name: 'Миша', trips: 1, titles: [{ title: 'novelist', times: 1 }] }], knowing: [] });
    expect(stats('EMPT')).toEqual({ trips: 0, players: [], knowing: [] });
  });

  it('all of a trip or nothing', () => {
    const { db, store } = prepared();
    const before = counts(db);
    expect(() => store.saveTrip(trip('ABCD', { Новый: null }, [['Новый', 'Аня', 1, 2]]))).toThrow(/CHECK/);
    expect(() => store.saveTrip(trip('ABCD', { Новый: null }, [['Новый', 'новый', 1, 1]]))).toThrow(/CHECK/);
    expect(() => store.saveTrip(trip('GONE', { Новый: null }, []))).toThrow(/FOREIGN KEY/);
    expect(counts(db)).toEqual(before);
  });

  it('go together with the company', () => {
    const { db, companies, owner } = prepared();
    expect(companies.remove('ABCD', hashOwnerToken(owner))).toBe(true);
    expect(counts(db)).toEqual([1, 1, 1, 0]); // only those of WXYZ
  });
});
