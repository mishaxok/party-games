import { describe, expect, it } from 'vitest';
import { packPoints, WHO_NO_PHOTO, type Drawing, type WhoDoodleCard, type WhoSettings } from '@party/shared';
import { photoPoints } from './scoring.js';
import { content, PLAIN, Table } from './table.fixture.js';

/** At the first stop, before the others: the camera itself is off. */
function posing(players = 4, settings: Partial<WhoSettings> = {}): Table {
  const table = new Table(players, { ...PLAIN, final: false, ...settings });
  expect(table.start()).toBe('ok');
  table.trip.plan[0]!.cards.unshift({ type: 'doodle', id: 'first.doodle' });
  table.next();
  expect(table.trip.current!.card.type).toBe('doodle');
  return table;
}
const card = (table: Table, id: string | null = 'p1') => table.view(id).game.trip!.card as WhoDoodleCard;
const heroOf = (table: Table) => card(table).heroId;
const friendsOf = (table: Table) => table.ids.filter((id) => id !== heroOf(table));
/** Everybody's is another one. */
const drawingBy = (id: string): Drawing => [[2, 1, packPoints([{ x: Number(id.slice(1)) / 20, y: 0.25 }])]];
const authorOf = (table: Table, number: number) => table.ids.find((id) => card(table, id).own === number)!;
const numberOf = (table: Table, authorId: string) => card(table, authorId).own!;

function drawing(players?: number, settings?: Partial<WhoSettings>): Table {
  const table = posing(players, settings);
  expect(table.photo(heroOf(table), 'selfie')).toBe('ok');
  return table;
}
function voting(players?: number, settings?: Partial<WhoSettings>): Table {
  const table = drawing(players, settings);
  for (const id of table.ids) expect(table.answer(id, drawingBy(id))).toBe('ok');
  return table;
}

describe('"finish the friend"', () => {
  it('the photo, the drawings, the votes, the points', () => {
    const table = posing();
    const hero = heroOf(table);
    const { names, step } = table.view().game.trip!;
    expect(content.doodle.map(({ text }) => text.replace('{hero}', names[hero]!))).toContain(card(table).text);
    expect(step).toMatchObject({ kind: 'choice', durationMs: 45_000 });
    expect(card(table)).toMatchObject({ stage: 'photo', photo: null, entry: null, drawings: null, joker: null, swapUntil: null, answered: { count: 0, total: 1 } });
    for (const id of friendsOf(table)) {
      expect(table.photo(id, 'not wanted')).toBe('INVALID_ACTION');
      expect(table.answer(id, WHO_NO_PHOTO)).toBe('INVALID_ANSWER');
    }
    expect(table.photo(hero, 'selfie')).toBe('ok');

    expect(table.view().game.trip!.step).toMatchObject({ kind: 'choice', durationMs: 90_000 });
    expect(card(table)).toMatchObject({ stage: 'drawing', photo: 'selfie', entry: { drawing: [], ready: false }, answered: { count: 0, total: 4 } });
    for (const wrong of [[], 'line', 0, [[99, 0, 'AAAA']], WHO_NO_PHOTO]) expect(table.answer('p1', wrong as string)).toBe('INVALID_ANSWER');
    for (const id of table.ids) expect(table.answer(id, drawingBy(id))).toBe('ok');

    expect(table.view().game.trip!.step).toMatchObject({ kind: 'choice', durationMs: 30_000 });
    expect(card(table)).toMatchObject({ stage: 'voting', photo: 'selfie', entry: null, canVote: true, mine: null, outcome: null });
    expect(new Set(card(table).drawings).size).toBe(4);
    for (const wrong of [numberOf(table, 'p1'), 4, -1, 0.5, 'p2', null]) expect(table.answer('p1', wrong as number)).toBe('INVALID_ANSWER');
    for (const id of ['p1', 'p3', 'p4']) expect(table.answer(id, numberOf(table, 'p2'))).toBe('ok');
    const [third] = [numberOf(table, 'p3')];
    const second = numberOf(table, 'p2');
    expect(table.answer('p2', third)).toBe('ok');

    const { outcome, points, drawings } = card(table);
    expect(outcome!.counts[second]).toBe(3);
    expect(outcome!.counts[third]).toBe(1);
    expect(outcome!.votes).toEqual({ p1: second, p2: third, p3: second, p4: second });
    drawings!.forEach((id, i) => expect(table.drawing(id)).toEqual(drawingBy(outcome!.authors[i]!)));
    expect(points).toEqual({ p1: 0, p2: photoPoints(3, 4, 4), p3: photoPoints(1, 4, 4), p4: 0 });
    expect(table.trip.scores).toMatchObject({ p2: photoPoints(3, 4, 4) });
    table.next();
    expect(table.trip.current!.card.type).toBe('vote');
    expect(table.photos).toEqual([]);
    expect(table.drawing(drawings![0]!)).toBeNull();
  });

  it('without a photo they draw on the animal, whether the hero said so or the time ran out', () => {
    const table = posing();
    expect(table.answer(heroOf(table), WHO_NO_PHOTO)).toBe('ok');
    expect(card(table)).toMatchObject({ stage: 'drawing', photo: null });
    const late = posing();
    late.wait(45_000);
    expect(card(late)).toMatchObject({ stage: 'drawing', photo: null });
    expect(late.photo(heroOf(late), 'late')).toBe('INVALID_ACTION');
    expect(late.photos).toEqual([]);
  });

  it('the draft counts when the time is over, and is there after a reload', () => {
    const table = drawing();
    expect(table.send('p2', { type: 'draft', step: table.trip.step.id, texts: drawingBy('p2') })).toBe('ok');
    table.answer('p3', drawingBy('p3'));
    expect(card(table, 'p2').entry).toEqual({ drawing: drawingBy('p2'), ready: false });
    expect(card(table, 'p3').entry).toEqual({ drawing: drawingBy('p3'), ready: true });
    table.wait(90_000);
    expect(card(table).drawings).toHaveLength(2);
    expect(table.send('p2', { type: 'draft', step: table.trip.step.id, texts: drawingBy('p2') })).toBe('INVALID_ANSWER');
  });

  it.each([0, 1])('with %i drawings there is nothing to vote for and there are no points', (count) => {
    const table = drawing();
    for (const id of table.ids.slice(0, count)) table.answer(id, drawingBy(id));
    table.wait(90_000);
    expect(table.trip.step.kind).toBe('reveal');
    expect(card(table)).toMatchObject({ stage: 'voting', points: {}, outcome: { voted: false, votes: {} } });
    expect(card(table).drawings).toHaveLength(count);
  });

  it('many drawings take longer to look at', () => {
    expect(voting(9).view().game.trip!.step.durationMs).toBe(36_000);
  });
});

describe('nobody is told', () => {
  it('what the others draw, before all have drawn', () => {
    const table = drawing();
    table.answer('p2', drawingBy('p2'));
    const [[, , points]] = drawingBy('p2') as [Drawing[number]];
    for (const id of ['p1', 'p3', 'p4', null]) expect(JSON.stringify(table.view(id))).not.toContain(points);
    const { seed } = table.trip.current!.card as unknown as { seed: string };
    for (let i = 0; i < 4; i++) expect(table.drawing(`${seed}-${i}`)).toBeNull();
    expect(JSON.stringify(table.view('p1'))).not.toContain(seed);
  });

  it('whose drawing it is and who has voted, before the reveal', () => {
    const table = voting();
    table.answer('p2', numberOf(table, 'p3'));
    expect(card(table, 'p1')).toMatchObject({ mine: null, outcome: null, points: null, answered: { count: 1, total: 4 } });
    const { own: _own, ...first } = card(table, 'p1');
    const { own: _other, ...last } = card(table, 'p4');
    expect(first).toEqual(last);
    expect(card(table, null).own).toBeNull();
  });

  it('by the order of the drawings', () => {
    const orders = new Set(Array.from({ length: 12 }, (_, seed) => {
      const table = new Table(4, { ...PLAIN, final: false }, seed + 1);
      table.start();
      table.trip.plan[0]!.cards.unshift({ type: 'doodle', id: 'first.doodle' });
      table.next();
      table.photo(heroOf(table), 'selfie');
      for (const id of table.ids) table.answer(id, drawingBy(id));
      return [0, 1, 2, 3].map((i) => authorOf(table, i)).join();
    }));
    expect(orders.size).toBeGreaterThan(3);
  });

  it('the votes, if they are anonymous: only their number', () => {
    const table = voting(4, { anonymous: true });
    table.answerAll();
    expect(card(table).outcome).toMatchObject({ votes: null, voted: true });
  });
});

describe('somebody leaves', () => {
  it('the hero before the photo: the card is cancelled', () => {
    const table = posing(5);
    const other = friendsOf(table)[0]!;
    table.leave(heroOf(table));
    expect(table.trip.step.kind).toBe('reveal');
    expect(card(table, other)).toMatchObject({ cancelled: true, points: null });
    expect(table.trip.scores).toEqual({});
  });

  it.each(['drawing', 'voting', 'reveal'])('the hero later (%s): their photo is gone at once, the card goes on', (when) => {
    const table = when === 'drawing' ? drawing(5) : voting(5);
    if (when === 'reveal') table.answerAll();
    const [hero, other] = [heroOf(table), friendsOf(table)[0]!];
    expect(table.photos).toEqual(['selfie']);
    table.leave(hero);
    expect(table.photos).toEqual([]);
    expect(card(table, other)).toMatchObject({ photo: null, heroId: hero, cancelled: false });
    if (when === 'drawing') table.ids.forEach((id) => table.answer(id, drawingBy(id)));
    expect(card(table, other).drawings).toHaveLength(when === 'drawing' ? 4 : 5);
    if (when !== 'reveal') table.answerAll();
    expect(table.trip.step.kind).toBe('reveal');
  });

  it('anybody else: nobody waits for them, their drawing stays, their vote does not', () => {
    const table = drawing(5);
    const [gone, other, third] = friendsOf(table) as [string, string, string];
    for (const id of table.ids) if (id !== gone) table.answer(id, drawingBy(id));
    table.leave(gone);
    expect(card(table, other)).toMatchObject({ stage: 'voting', drawings: { length: 4 } });
    table.answer(other, numberOf(table, third));
    table.leave(other);
    expect(card(table, third)).toMatchObject({ drawings: { length: 4 }, answered: { count: 0, total: 3 } });
  });
});

describe('the camera is another app', () => {
  it('the hero is waited for till the time is over', () => {
    const table = posing();
    const hero = heroOf(table);
    table.drop(hero);
    table.wait(40_000);
    expect(card(table).stage).toBe('photo');
    table.comeBack(hero);
    expect(table.photo(hero, 'selfie')).toBe('ok');
    expect(card(table).stage).toBe('drawing');
  });

  it('a lost phone that draws is waited for as always', () => {
    const table = drawing();
    const [lost, ...others] = friendsOf(table) as [string, ...string[]];
    table.drop(lost);
    for (const id of [heroOf(table), ...others]) table.answer(id, drawingBy(id));
    table.wait(16_000);
    expect(card(table).stage).toBe('voting');
  });
});

it('a long trip deals it, with a hero whose turn it is', () => {
  const table = new Table(4, { ...PLAIN, camera: true, length: 'long' });
  table.start();
  table.toCard('doodle');
  const hero = heroOf(table);
  const before = table.trip.heroCounts[hero] ?? 0;
  expect(before).toBe(Math.min(...table.ids.map((id) => table.trip.heroCounts[id] ?? 0)));
  table.playUntil((trip) => trip.step.kind === 'reveal' && trip.current!.card.type === 'doodle');
  expect(table.trip.heroCounts[hero]).toBe(before + 1);
  expect(table.trip.cardsPlayed).toBeGreaterThan(0);
  table.finish();
});
