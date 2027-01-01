// "In sync": a trip for two who play together, and its card "telepathy".
import { describe, expect, it } from 'vitest';
import { WHO_LEVELS, type WhoSettings, type WhoSyncCard } from '@party/shared';
import { MAX_SYNC_LENGTH } from './cards/sync.js';
import { syncPlan } from './plan.js';
import { defaultSettings } from './settings.js';
import { content, seeded, Table } from './table.fixture.js';

function started(settings: Partial<WhoSettings> = {}, seed = 1): Table {
  const table = new Table(2, { program: 'sync', ...settings }, seed);
  expect(table.start()).toBe('ok');
  return table;
}
function telepathy(): Table {
  const table = started();
  table.toCard('sync');
  return table;
}
const game = (table: Table, id = 'p1') => table.view(id).game;
const card = (table: Table, id = 'p1') => game(table, id).trip!.card as WhoSyncCard;
const write = (table: Table, one: string, two: string) => {
  const { id } = table.trip.step;
  expect(table.answer('p1', [one], id)).toBe('ok');
  expect(table.answer('p2', [two], id)).toBe('ok');
};
const same = (table: Table, id: string, step = table.trip.step.id) => table.send(id, { type: 'same', step });

describe('the plan', () => {
  it('three stops of three votes, two heroes and two topics, nothing twice', () => {
    const random = seeded(3);
    for (const level of WHO_LEVELS) {
      for (let i = 0; i < 50; i++) {
        const plan = syncPlan(content, { ...defaultSettings(), program: 'sync', level }, { seenCards: [], seenStops: [] }, random);
        expect(plan.map((stop) => stop.cards.map(({ type }) => type))).toEqual(Array.from({ length: 3 }, () => ['vote', 'vote', 'vote', 'hero', 'hero', 'sync', 'sync']));
        expect(new Set(plan.flatMap((stop) => stop.cards.map(({ id }) => id))).size).toBe(21);
        const adult = plan.filter(({ id }) => content.stops.find((stop) => stop.id === id)!.level === 2);
        expect(adult).toHaveLength(level === 2 ? 2 : 0);
      }
    }
  });

  it('each of the two is the hero once a stop', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const table = started({}, seed);
      const heroes: string[][] = [[], [], []];
      while (table.view().phase === 'playing') {
        const { current, position, step } = table.trip;
        if (step.kind === 'choice' && current!.heroId) heroes[position.stop]!.push(current!.heroId);
        if (step.kind === 'choice') table.answerAll();
        else table.next();
      }
      for (const stop of heroes) expect(stop.toSorted()).toEqual(['p1', 'p2']);
    }
  });

  it('the next one has other questions and topics', () => {
    const table = started();
    const first = table.trip.plan.flatMap((stop) => stop.cards.map(({ id }) => id));
    table.finish();
    expect(table.start()).toBe('ok');
    expect(table.trip.plan.flatMap((stop) => stop.cards.map(({ id }) => id)).filter((id) => first.includes(id))).toEqual([]);
  });
});

describe('the start', () => {
  it('for two exactly, with three stops, and 18+ asks both', () => {
    expect(new Table(1, { program: 'sync' }).start()).toBe('NOT_ENOUGH_PLAYERS');
    expect(new Table(3, { program: 'sync' }).start()).toBe('TOO_MANY_PLAYERS');
    expect(new Table(2, { program: 'sync', themes: ['work', 'home'] }).start()).toBe('NOT_ENOUGH_STOPS');
    // The length is for the trip only.
    expect(new Table(2, { program: 'sync', length: 'long', themes: ['work', 'home', 'internet'] }).start()).toBe('ok');
    expect(new Table(2, { program: 'sync', level: 2 }).start()).toBe('NOT_ALL_ADULTS');
  });
});

describe('telepathy', () => {
  it('a topic, 20 seconds, no joker and no other question', () => {
    const table = telepathy();
    expect(game(table).trip!.step.durationMs).toBe(20_000);
    expect(card(table)).toMatchObject({ entry: { texts: [''], maxLength: MAX_SYNC_LENGTH }, outcome: null, isMatch: null, joker: null, swapUntil: null });
    expect(content.sync.map(({ text }) => text)).toContain(card(table).text);
    expect(table.swap('p1')).toBe('SWAP_OVER');
    for (const bad of [[''], ['x'.repeat(MAX_SYNC_LENGTH + 1)], ['a', 'b'], 'a', 1]) expect(table.answer('p1', bad as string[])).toBe('INVALID_ANSWER');
    expect(table.answer('p1', ['a'], undefined, true)).toBe('NO_JOKER');
  });

  it.each([
    ['Палатка', 'палатка!', true],
    ['палатка', 'палатку', true],
    ['ёж', 'еж', true],
    ['кот', 'кит', false],
    ['палатка', 'спальник', false],
  ])('%s and %s: %s', (one, two, isMatch) => {
    const table = telepathy();
    write(table, one, two);
    expect(card(table)).toMatchObject({ isMatch, entry: null, outcome: { answers: { p1: one, p2: two }, same: [] }, points: {} });
  });

  it('nobody sees the other’s answer before the reveal', () => {
    const table = telepathy();
    table.answer('p1', ['секрет']);
    expect(JSON.stringify(table.view('p2'))).not.toContain('секрет');
    expect(card(table, 'p2').answered).toEqual({ count: 1, total: 2 });
  });

  it('a draft counts when the time is over; silence matches nothing, and there is nothing to agree on', () => {
    const table = telepathy();
    const { id } = table.trip.step;
    table.send('p1', { type: 'draft', step: id, texts: ['чай'] });
    table.wait(20_000);
    expect(card(table)).toMatchObject({ isMatch: false, outcome: { answers: { p1: 'чай' } } });
    for (const player of table.ids) expect(same(table, player)).toBe('INVALID_ACTION');
  });

  it('both say that it is the same: it counts; one is not enough, and it is once a card', () => {
    const table = telepathy();
    write(table, 'авто', 'машина');
    expect(same(table, 'p1')).toBe('ok');
    expect(same(table, 'p1')).toBe('ok');
    expect(card(table, 'p2')).toMatchObject({ isMatch: false, outcome: { same: ['p1'] } });
    expect(same(table, 'p2')).toBe('ok');
    expect(card(table)).toMatchObject({ isMatch: true });
    const { cards, matched } = table.trip.matches;
    table.next();
    expect(table.trip.matches).toEqual({ cards: cards + 1, matched: matched + 1 });
    write(table, 'авто', 'машина');
    same(table, 'p1');
    table.next();
    expect(table.trip.matches).toEqual({ cards: cards + 2, matched: matched + 1 });
  });

  it('there is nothing to agree on if they match, while they write, or on another card', () => {
    const table = started();
    table.toCard('vote');
    table.answer('p1', 'p1');
    table.answer('p2', 'p2');
    expect(same(table, 'p1')).toBe('INVALID_ACTION');
    table.toCard('sync');
    expect(same(table, 'p1')).toBe('STEP_OVER');
    write(table, 'да', 'да');
    expect(same(table, 'p1')).toBe('INVALID_ACTION');
    const old = table.trip.step.id;
    table.next();
    expect(same(table, 'p1', old)).toBe('STEP_OVER');
  });
});

describe('what is counted', () => {
  /** The first stop: the votes are the same `votes` times, the heroes are not guessed, the topics match. */
  function firstStop(votes: number): Table {
    const table = started();
    let voted = 0;
    table.playUntil((trip) => trip.step.kind === 'choice');
    while (table.trip.step.kind !== 'table') {
      const { step, current } = table.trip;
      if (step.kind !== 'choice') {
        table.next();
      } else if (current!.card.type === 'vote') {
        table.answer('p1', 'p1', step.id);
        table.answer('p2', voted++ < votes ? 'p1' : 'p2', step.id);
      } else if (current!.card.type === 'hero') {
        table.answer('p1', 0, step.id);
        table.answer('p2', 1, step.id);
      } else table.answerAll();
    }
    return table;
  }

  it('matches after a stop, without points, a table or a narrator who speaks of places', () => {
    const table = firstStop(2);
    expect(game(table).trip).toMatchObject({ table: null, matches: { matched: 4, cards: 7 }, stop: { number: 1, total: 3, times: 1 } });
    expect(game(table).line).toBeNull();
    expect(table.trip.scores).toEqual({});
    table.next();
    expect(game(table).trip).toMatchObject({ matches: null, step: { kind: 'intro' } });
    table.playUntil((trip) => trip.step.kind === 'table');
    expect(game(table).trip!.matches).toEqual({ matched: 7, cards: 7 }); // of this stop only
    table.finish();
    expect(game(table).results).toEqual({ program: 'sync', early: false, stops: 3, cards: 21, table: [], titles: {}, matches: { matched: 18, cards: 21 }, portraits: [] });
    expect(content.lines.sync_end).toContain(game(table).line);
  });

  it('a hero without an answer doesn’t count, a guesser without one is a miss', () => {
    const table = started();
    table.toCard('hero');
    const { heroId } = table.trip.current!;
    const other = table.ids.find((id) => id !== heroId)!;
    const before = table.trip.matches;
    table.answer(other, 0);
    table.wait(30_000);
    expect(game(table).trip!.card).toMatchObject({ cancelled: true, isMatch: null });
    table.next();
    expect(table.trip.matches).toEqual(before);
    // The other one is the hero now, and gets no guess.
    expect(table.trip.current!.heroId).toBe(other);
    table.answer(other, 0);
    table.wait(30_000);
    expect(game(table).trip!.card).toMatchObject({ cancelled: false, isMatch: false });
    table.next();
    expect(table.trip.matches).toEqual({ matched: before.matched, cards: before.cards + 1 });
  });

  it('one leaves on a reveal: the results at once, with that card in them', () => {
    const table = started();
    table.toCard('vote');
    table.answerAll('p1');
    table.leave('p2');
    expect(game(table).results).toMatchObject({ early: true, matches: { matched: 1, cards: 1 } });
  });

  it('one loses the connection: a minute, then the results; back in time, and it goes on', () => {
    const table = started();
    table.toCard('sync');
    table.drop('p2');
    table.wait(59_000);
    table.comeBack('p2');
    table.wait(60_000);
    expect(table.view().phase).toBe('playing');
    table.drop('p2');
    table.wait(60_000);
    expect(game(table).results).toMatchObject({ early: true });
  });

  it('the narrator never speaks of points', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const table = started({}, seed);
      for (let i = 0; table.view().phase === 'playing'; i++) {
        if (table.trip.step.kind !== 'choice') table.next();
        else if (i % 3 === 0) table.wait(60_000 / 2);
        else table.answerAll();
        expect(game(table).line ?? '').not.toMatch(/очк|ноль/i);
      }
    }
  });
});
