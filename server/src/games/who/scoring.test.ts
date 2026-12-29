import { describe, expect, it } from 'vitest';
import type { WhoHeroCard, WhoSettings, WhoVoteCard } from '@party/shared';
import { hero } from './cards/hero.js';
import { vote } from './cards/vote.js';
import { add, JOKERS, multiply, ranking, share } from './scoring.js';
import { PLAIN, Table } from './table.fixture.js';

/** The points of a vote: whom p1, p2, p3… named. */
const voted = (...named: string[]) =>
  Object.values(vote.score({ candidates: [], waitsFor: [], votes: Object.fromEntries(named.map((id, i) => [`p${i + 1}`, id])) }));
/** The points of a hero card: the hero's answer, then the guesses of the others. */
const guessed = (...answers: number[]) =>
  Object.values(hero.score({ heroId: 'p1', waitsFor: [], options: 4, answers: Object.fromEntries(answers.map((n, i) => [`p${i + 1}`, n])) }));

describe('"Who of us": 1000 × m / (n − 1), rounded to 50', () => {
  it('the example of the rules: three for one, two for another', () => {
    expect(voted('p2', 'p2', 'p2', 'p4', 'p4')).toEqual([500, 500, 500, 250, 250]);
  });
  it.each([3, 4, 5, 6, 7, 8, 9, 10])('%i players: 1000 if all agree, 0 if all differ, a share between', (n) => {
    const ids = Array.from({ length: n }, (_, i) => `p${i + 1}`);
    expect(voted(...ids.map(() => 'p1'))).toEqual(ids.map(() => 1000));
    expect(voted(...ids)).toEqual(ids.map(() => 0));
    const pair = Math.round(1000 / (n - 1) / 50) * 50;
    expect(voted('p1', 'p1', ...ids.slice(1, -1))).toEqual([pair, pair, ...ids.slice(2).map(() => 0)]);
  });
  it('counts those who have answered: one alone gets nothing', () => {
    expect(voted('p2')).toEqual([0]);
    expect(voted('p2', 'p2')).toEqual([1000, 1000]);
    expect(voted()).toEqual([]);
  });
});

describe('"What will the hero do": 1000 for a right guess, a share for the hero', () => {
  it('is counted among those who have guessed', () => {
    expect(guessed(2, 2, 2, 1, 0)).toEqual(expect.arrayContaining([1000, 1000, 0, 0, 500]));
    expect(hero.score({ heroId: 'h', waitsFor: [], options: 4, answers: { h: 0, a: 0, b: 1, c: 1 } })).toEqual({ h: 350, a: 1000, b: 0, c: 0 });
    expect(hero.score({ heroId: 'h', waitsFor: [], options: 4, answers: { h: 0, a: 0, b: 0 } })).toEqual({ h: 1000, a: 1000, b: 1000 });
    expect(hero.score({ heroId: 'h', waitsFor: [], options: 4, answers: { h: 3 } })).toEqual({ h: 0 });
  });
});

describe('the arithmetic', () => {
  it('rounds first and doubles then', () => {
    expect(share(1000, 1, 9)).toBe(100); // 111
    expect(multiply({ a: share(1000, 1, 9), b: 0, c: 250 }, ['a', 'b'], 1)).toEqual({ a: 200, b: 0, c: 250 });
    expect(multiply({ a: 500, b: 0 }, [], 2)).toEqual({ a: 1000, b: 0 });
    expect(add({ a: 50 }, { a: 100, b: 0 })).toEqual({ a: 150, b: 0 });
  });
  it('equal points share a place', () => {
    const players = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase() }));
    const rows = ranking(players, { a: 100, b: 500, c: 500 }, { c: 200 });
    expect(rows.map(({ playerId, place, points, gained }) => [playerId, place, points, gained])).toEqual([
      ['b', 1, 500, 0], ['c', 1, 500, 200], ['a', 3, 100, 0], ['d', 4, 0, 0],
    ]);
    expect(rows.map((row) => row.before)).toEqual([1, 2, 3, 4]); // c had 300
    expect(ranking(players, {}, {}, true).map((row) => row.before)).toEqual([null, null, null, null]);
  });
});

function onCard(type: 'vote' | 'hero' = 'vote', players = 4, settings: Partial<WhoSettings> = {}): Table {
  const table = new Table(players, { ...PLAIN, ...settings });
  table.start();
  table.toCard(type);
  return table;
}
const cardOf = (table: Table, id = 'p1') => table.view(id).game.trip!.card!;

describe('jokers', () => {
  it.each(['short', 'normal', 'long'] as const)('%s: so many a trip, each doubles one card', (length) => {
    const table = onCard('vote', 4, { length });
    for (let left: number = JOKERS[length]; left > 0; left--) {
      table.toCard('vote');
      expect(cardOf(table).joker).toEqual({ left, mine: false });
      expect(table.answer('p1', 'p2', undefined, true)).toBe('ok');
      expect(cardOf(table).joker).toEqual({ left, mine: true });
      for (const id of ['p2', 'p3', 'p4']) table.answer(id, 'p2');
      expect(cardOf(table).points).toEqual({ p1: 2000, p2: 1000, p3: 1000, p4: 1000 });
      expect(cardOf(table, 'p3').jokers).toEqual(['p1']);
    }
    table.next();
    table.playUntil((trip) => trip.step.kind === 'choice' && trip.current!.heroId !== 'p1');
    expect(cardOf(table).joker).toMatchObject({ left: 0 });
    const answer = table.trip.current!.card.type === 'vote' ? 'p2' : 0;
    expect(table.answer('p1', answer, undefined, true)).toBe('NO_JOKER');
    expect(table.answer('p1', answer)).toBe('ok');
  });

  it('can be taken back with another answer, and must be a yes or no', () => {
    const table = onCard();
    table.answer('p1', 'p2', undefined, true);
    table.answer('p1', 'p3');
    expect(cardOf(table).joker).toEqual({ left: 3, mine: false });
    for (const joker of [1, 'yes', null, {}]) {
      expect(table.send('p1', { type: 'answer', step: table.trip.step.id, answer: 'p2', joker })).toBe('INVALID_ANSWER');
    }
  });

  it('not for the hero, and none on the last stop, which counts double', () => {
    const table = onCard('hero', 4, { length: 'short', final: false });
    const { heroId } = table.trip.current!;
    expect(cardOf(table, heroId!).joker).toBeNull();
    expect(table.answer(heroId!, 0, undefined, true)).toBe('NO_JOKER');

    table.playUntil((trip) => trip.position.stop === 1);
    expect(table.view().game.trip!.stop.times).toBe(2);
    table.toCard('vote');
    expect(cardOf(table).joker).toBeNull();
    expect(table.answer('p1', 'p2', undefined, true)).toBe('NO_JOKER');
    table.answerAll('p2');
    expect(cardOf(table).points).toEqual({ p1: 2000, p2: 2000, p3: 2000, p4: 2000 });
  });

  it('come back if the question is replaced or does not count', () => {
    const table = onCard('hero');
    const { heroId } = table.trip.current!;
    const [guesser] = table.ids.filter((id) => id !== heroId);
    table.answer(guesser!, 1, undefined, true);
    table.swap(guesser!);
    expect(cardOf(table, guesser).joker).toEqual({ left: 3, mine: false });
    table.answer(guesser!, 1, undefined, true);
    table.wait(30_000); // the hero says nothing
    expect(cardOf(table, guesser)).toMatchObject({ cancelled: true, points: null, jokers: null });
    expect(table.trip.scores[guesser!]).toBe(3000); // the three votes before
    table.toCard('vote');
    expect(cardOf(table, guesser).joker).toEqual({ left: 3, mine: false });
  });

  it('are nobody’s business before the reveal', () => {
    const [with_, without] = [onCard(), onCard()];
    with_.answer('p2', 'p3', undefined, true);
    without.answer('p2', 'p3');
    expect(with_.view('p1').game).toEqual(without.view('p1').game);
    expect(cardOf(with_)).toMatchObject({ points: null, jokers: null, counts: null });
    expect(with_.view(null).game.trip!.card!.joker).toBeNull();
  });
});

describe('the table', () => {
  it('adds up the cards of a stop, and of the trip', () => {
    const table = onCard('vote', 4, { length: 'short', final: false, jokes: true });
    table.playUntil((trip) => trip.step.kind === 'table');
    const row = (id: string, t = table.view().game.trip!.table!) => t.find((r) => r.playerId === id)!;
    const jokesOf = (others: Record<string, number>) => table.ids.map((id) => row(id).points - others[id]!).sort((a, b) => a - b);
    const same = (points: number) => Object.fromEntries(table.ids.map((id) => [id, points]));
    // Two votes and two hero cards (the hero gets 1000 too when all answer the same), then the jokes: in each battle one of the two got both votes.
    expect(jokesOf(same(4000))).toEqual([0, 0, 1500, 1500]);
    for (const id of table.ids) expect(row(id).gained).toBe(row(id).points);
    const first = Object.fromEntries(table.ids.map((id) => [id, row(id).points]));
    table.next();
    expect(table.view().game.trip!.table).toBeNull();
    table.toCard('quip');
    expect([table.trip.scores.p2, table.trip.stopScores.p2]).toEqual([first.p2! + 8000, 8000]);
    table.playUntil((trip) => trip.step.kind === 'table');
    expect(jokesOf(Object.fromEntries(table.ids.map((id) => [id, first[id]! + 8000])))).toEqual([0, 0, 3000, 3000]);
    const { points } = row('p2');
    expect(row('p2').gained).toBe(points - first.p2!);
    table.next();
    expect(table.view().game.results).toMatchObject({ early: false, stops: 2, cards: 10 });
    expect(row('p2', table.view().game.results!.table)).toMatchObject({ name: 'P2', points });
  });

  it('has whoever is offline, not whoever has left; the points of the others stay', () => {
    const table = onCard('vote', 5);
    for (const id of table.ids) table.answer(id, 'p5');
    table.leave('p5');
    table.drop('p4');
    table.playUntil((trip) => trip.step.kind === 'table');
    const rows = table.view().game.trip!.table!;
    expect(rows.map((r) => r.playerId).sort()).toEqual(['p1', 'p2', 'p3', 'p4']);
    expect(rows.find((r) => r.playerId === 'p1')!.points).toBeGreaterThanOrEqual(1000);
  });

  it('a card that does not count brings nothing', () => {
    const table = onCard('hero');
    const before = table.trip.scores;
    table.leave(table.trip.current!.heroId!);
    expect(table.trip.scores).toEqual(before);
  });
});

describe('anonymous votes', () => {
  it('only how many named each player; own points only in the table', () => {
    const table = onCard('vote', 4, { anonymous: true });
    table.answer('p1', 'p2', undefined, true);
    for (const id of ['p2', 'p3', 'p4']) table.answer(id, 'p2');
    const card = cardOf(table) as WhoVoteCard;
    expect(card).toMatchObject({ counts: { p2: 4 }, votes: null, points: null, jokers: null, mine: 'p2' });
    // Heroes' cards are as open as ever.
    table.toCard('hero');
    table.answerAll();
    expect((cardOf(table) as WhoHeroCard).truth).not.toBeNull();
    expect(cardOf(table).points).not.toBeNull();
    table.playUntil((trip) => trip.step.kind === 'table');
    expect(table.view().game.trip!.table![0]).toMatchObject({ playerId: 'p1', points: 6000 });
  });

  it('not for three; promised at the start, they stay so when only three are left', () => {
    const three = onCard('vote', 3, { anonymous: true });
    three.answerAll();
    expect(three.view().game.trip!.anonymous).toBe(false);
    expect((cardOf(three) as WhoVoteCard).votes).not.toBeNull();

    const four = onCard('vote', 4, { anonymous: true });
    four.leave('p4');
    four.answerAll();
    expect(four.view().game.trip!.anonymous).toBe(true);
    expect((cardOf(four) as WhoVoteCard).votes).toBeNull();
  });
});
