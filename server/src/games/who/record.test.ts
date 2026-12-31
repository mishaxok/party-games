// What a company's statistics hear of a trip: who has guessed right about whom, and the titles.
import { describe, expect, it } from 'vitest';
import { momentOf } from '../../core/game.js';
import type { Room } from '../../core/rooms.js';
import { silentLogger } from '../../logger.js';
import { createMetrics } from '../../metrics.js';
import { whoGame } from './definition.js';
import type { Knowing } from './knowing.js';
import { tripRecord } from './record.js';
import { tripOf, type WhoSlot } from './state.js';
import { contents, PLAIN, Table } from './table.fixture.js';

const asCompany = (room: Room<WhoSlot>) => momentOf({ ...room, company: { name: 'Friends', ownerTokenHash: '' } });
const sorted = (knowing: readonly Knowing[]) => knowing.toSorted((a, b) => a.guesserId.localeCompare(b.guesserId));

/** Plays until the results; the room just before them and after. */
function toResults(table: Table) {
  for (let i = 0; i < 1000; i++) {
    const before = table.room;
    if (table.trip.step.kind === 'choice') table.answerAll();
    else table.next();
    if (!tripOf(table.room.game)) return { before, after: table.room };
  }
  throw new Error('never got there');
}

describe('who knows whom', () => {
  it('a guess about the hero, right or wrong; a vote says nothing', () => {
    const table = new Table(4, PLAIN);
    table.start();
    table.toCard('vote');
    table.answerAll('p2');
    expect(table.trip.knowing).toEqual([]);

    table.toCard('hero');
    const hero = table.trip.current!.heroId!;
    const [right, wrong, silent] = table.ids.filter((id) => id !== hero) as [string, string, string];
    table.answer(hero, 1);
    table.answer(right, 1);
    table.answer(wrong, 0);
    table.wait(60_000);
    expect(table.trip.step.kind).toBe('reveal');
    expect(sorted(table.trip.knowing)).toEqual(sorted([
      { guesserId: right, aboutId: hero, guesses: 1, guessed: 1 },
      { guesserId: wrong, aboutId: hero, guesses: 1, guessed: 0 },
    ]));
    expect(table.trip.knowing.some(({ guesserId }) => guesserId === silent)).toBe(false);
    expect(JSON.stringify(table.view())).not.toContain('knowing');
  });

  it('the hero gave no answer: there was nothing to guess', () => {
    const table = new Table(3, PLAIN);
    table.start();
    table.toCard('hero');
    const hero = table.trip.current!.heroId!;
    for (const id of table.ids) if (id !== hero) table.answer(id, 0);
    table.wait(60_000);
    expect(table.trip.current!.cancelled).toBe(true);
    expect(table.trip.knowing).toEqual([]);
  });

  it('the truth about the hero: found or written', () => {
    const table = new Table(4, { ...PLAIN, heroTruth: true });
    table.start();
    table.toCard('truthHero');
    const known = table.trip.knowing;
    const hero = table.trip.current!.heroId!;
    const [writer, finder, fooled] = table.ids.filter((id) => id !== hero) as [string, string, string];
    table.answer(hero, ['пирожки']);
    table.answer(writer, ['Пирожки!']);
    table.answer(finder, ['компот']);
    table.answer(fooled, ['борщ']);
    const { options } = table.trip.current!.data as { options: { isTrue: boolean; authors: string[] }[] };
    const truth = options.findIndex(({ isTrue }) => isTrue);
    table.answer(finder, truth);
    table.answer(fooled, options.findIndex(({ authors }) => authors.includes(finder)));
    table.answer(writer, options.findIndex(({ authors }) => authors.includes(finder)));
    expect(table.trip.step.kind).toBe('reveal');
    const about = (knowing: readonly Knowing[], id: string) => {
      const pair = knowing.find(({ guesserId, aboutId }) => guesserId === id && aboutId === hero);
      return [pair?.guesses ?? 0, pair?.guessed ?? 0] as const;
    };
    const news = [writer, finder, fooled].map((id) => {
      const [after, before] = [about(table.trip.knowing, id), about(known, id)];
      return [after[0] - before[0], after[1] - before[1]];
    });
    expect(news).toEqual([[1, 1], [1, 1], [1, 0]]);
  });

  it('whose fact it is: every fact is a guess about its author', () => {
    const table = new Table(4, { ...PLAIN, whose: true });
    table.start();
    table.toCard('whose');
    const before = table.trip.knowing.reduce((sum, { guesses }) => sum + guesses, 0);
    table.answerAll(); // the facts
    const author = (table.trip.current!.data as { turns: { authorId: string }[] }).turns[0]!.authorId;
    for (const id of table.ids) table.answer(id, id === author ? table.ids.find((other) => other !== id)! : author);
    expect(table.trip.step.kind).toBe('reveal');
    expect(table.trip.knowing.reduce((sum, { guesses }) => sum + guesses, 0) - before).toBe(3);
    expect(table.trip.knowing.filter(({ aboutId, guessed }) => aboutId === author && guessed > 0)).toHaveLength(3);
  });

  it('an evening of lies about us: a guess about every hero', () => {
    const table = new Table(4, { program: 'aboutUs', final: false });
    table.start();
    table.toCard('aboutUs');
    table.playUntil((trip) => trip.step.kind === 'table');
    expect(new Set(table.trip.knowing.map(({ aboutId }) => aboutId))).toEqual(new Set(table.ids));
  });

  it('the votes are secret: nothing is kept', () => {
    const table = new Table(5, { ...PLAIN, anonymous: true });
    table.start();
    expect(table.trip.anonymous).toBe(true);
    const { before, after } = toResults(table);
    expect(tripOf(before.game)!.knowing).toEqual([]);
    const record = tripRecord(asCompany(before), asCompany(after), 0)!;
    expect(record.guesses).toEqual([]);
    expect(record.players.every(({ title }) => title !== null)).toBe(true);
  });
});

describe('the record of a trip', () => {
  it('a whole trip of a company: everybody has a title', () => {
    const table = new Table(4, { ...PLAIN, length: 'short' });
    table.start();
    const { before, after } = toResults(table);
    const record = tripRecord(asCompany(before), asCompany(after), Date.UTC(2027, 0, 1))!;
    expect(record).toMatchObject({ companyCode: 'ABCD', program: 'trip', early: false, endedAt: '2027-01-01T00:00:00.000Z' });
    expect(record.cards).toBeGreaterThan(0);
    expect(record.players.map(({ name }) => name)).toEqual(['P1', 'P2', 'P3', 'P4']);
    expect(record.players.every(({ title }) => title !== null)).toBe(true);
    expect(record.guesses.length).toBeGreaterThan(0);
    // Nothing else: a new field must be thought over first (no questions, no answers).
    expect(Object.keys(record).toSorted()).toEqual(['cards', 'companyCode', 'early', 'endedAt', 'guesses', 'players', 'program']);

    expect(tripRecord(momentOf(before), momentOf(after), 0)).toBeNull(); // an ordinary room
    expect(tripRecord(asCompany(after), asCompany(after), 0)).toBeNull(); // saved already
  });

  it('cut short: guesses, those of the one who left too, but no titles', () => {
    const table = new Table(3, PLAIN);
    table.start();
    table.toCard('hero');
    table.answerAll(0);
    const before = table.room;
    const leaver = table.ids.at(-1)!;
    table.leave(leaver);
    const record = tripRecord(asCompany(before), asCompany(table.room), 0)!;
    expect(record.early).toBe(true);
    expect(record.players).toEqual([{ name: 'P1', title: null }, { name: 'P2', title: null }]);
    expect(record.guesses).toHaveLength(2);
    expect(record.guesses.some(({ guesserName, aboutName }) => [guesserName, aboutName].includes('P3'))).toBe(true);
  });

  it('cut short before the first card: nothing to save', () => {
    const table = new Table(3, PLAIN);
    table.start();
    const before = table.room;
    table.leave('p3');
    expect(table.room.game.state?.phase).toBe('results');
    expect(tripRecord(asCompany(before), asCompany(table.room), 0)).toBeNull();
  });

  it('a trip that cannot be saved does not stop the game, and is counted as an error', () => {
    const table = new Table(3, PLAIN);
    table.start();
    table.toCard('hero');
    table.answerAll(0);
    const before = table.room;
    table.leave('p3');
    const metrics = createMetrics();
    const saveTrip = () => {
      throw new Error('disk full');
    };
    const game = whoGame(contents, { metrics, trips: { saveTrip } });
    game.onChange!(asCompany(before), asCompany(table.room), { log: silentLogger, now: 0 });
    expect(metrics.render({ rooms: 0, playersOnline: 0, roundsInProgress: 0 })).toContain('party_errors_total{kind="trip_not_saved"} 1\n');
  });

  it('"in sync" gives no titles, but the two learn how well they know each other', () => {
    const table = new Table(2, { program: 'sync' });
    table.start();
    const { before, after } = toResults(table);
    const record = tripRecord(asCompany(before), asCompany(after), 0)!;
    expect(record.players).toEqual([{ name: 'P1', title: null }, { name: 'P2', title: null }]);
    expect(record.guesses.map(({ guesserName, guesses }) => [guesserName, guesses]).toSorted()).toEqual([['P1', 3], ['P2', 3]]);
  });
});
