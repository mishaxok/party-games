// "Whose fact is it?": where it is on a trip, who writes what, who may know the author, the points.
import { describe, expect, it } from 'vitest';
import type { WhoSettings, WhoWhoseCard } from '@party/shared';
import type { WhoseData } from './cards/whose.js';
import { buildPlan } from './plan.js';
import { defaultSettings } from './settings.js';
import { content, seeded, Table } from './table.fixture.js';

function writing(players = 4, settings: Partial<WhoSettings> = {}, seed = 1): Table {
  const table = new Table(players, { length: 'short', ...settings }, seed);
  expect(table.start()).toBe('ok');
  table.toCard('whose');
  return table;
}
const factOf = (id: string) => `Факт-${id}-конец`;
/** `ids` have written, the others nothing; `facts`: not the usual ones. */
function guessing(players = 4, settings: Partial<WhoSettings> = {}, facts: Record<string, string> = {}, ids?: string[], seed = 1): Table {
  const table = writing(players, settings, seed);
  for (const id of ids ?? table.ids) expect(table.answer(id, [facts[id] ?? factOf(id)])).toBe('ok');
  if (ids) table.wait(60_000);
  return table;
}
const card = (table: Table, id: string | null = table.ids[0]!) => table.view(id).game.trip!.card as WhoWhoseCard;
const data = (table: Table) => table.trip.current!.data as WhoseData;
const step = (table: Table) => table.view(table.ids[0]).game.trip!.step;
const authorOf = (table: Table) => data(table).turns[data(table).at]!.authorId;
const guessersOf = (table: Table) => table.ids.filter((id) => id !== authorOf(table));
const everybody = (table: Table) => [...table.ids, null];
/** Everybody names the author, who names somebody. */
function allRight(table: Table): void {
  const [author, guessers] = [authorOf(table), guessersOf(table)];
  table.answer(author, guessers[0]!);
  for (const id of guessers) table.answer(id, author);
  expect(step(table).kind).toBe('reveal');
}

describe('where it is on a trip', () => {
  const plan = (settings: Partial<WhoSettings>, players: number, seed = 1) =>
    buildPlan(content, { ...defaultSettings(), ...settings }, { seenCards: [], seenStops: [] }, seeded(seed), players);

  it.each(['short', 'normal', 'long'] as const)('%s: the last card of the first stop for four or more, none for three', (length) => {
    for (const level of [0, 1, 2] as const) {
      for (let seed = 1; seed <= 20; seed++) {
        for (const players of [4, 10]) {
          const stops = plan({ length, level }, players, seed);
          expect(stops.flatMap(({ cards }, i) => cards.flatMap(({ type }, at) => (type === 'whose' ? [[i, at]] : [])))).toEqual([[0, 5]]);
          expect(stops[0]!.cards[5]!.id.startsWith(`${stops[0]!.id}.whose.`)).toBe(true);
        }
      }
    }
    const types = (stops: ReturnType<typeof plan>) => stops.flatMap(({ cards }) => cards.map(({ type }) => type));
    expect(types(plan({ length }, 3))).not.toContain('whose');
    expect(types(plan({ length, whose: false }, 4))).not.toContain('whose');
  });

  it('the setting is on or off, nothing else', () => {
    const table = new Table();
    expect(table.change({ whose: 'no' })).toBe('INVALID_SETTINGS');
    expect(table.change({ whose: false })).toBe('ok');
    expect(table.view().game.settings.whose).toBe(false);
  });
});

describe('writing', () => {
  it('the same topic for everybody, a minute, 80 characters, no jokers', () => {
    const table = writing();
    expect(step(table).durationMs).toBe(60_000);
    expect(new Set(table.ids.map((id) => card(table, id).text)).size).toBe(1);
    expect(card(table).text).not.toBe('');
    for (const id of table.ids) {
      expect(card(table, id)).toMatchObject({ entry: { texts: [''], ready: false, maxLength: 80 }, turn: null, candidates: [], mine: null, outcome: null, joker: null, answered: { count: 0, total: 4 } });
      expect(table.answer(id, ['x'.repeat(81)])).toBe('INVALID_ANSWER');
      expect(table.answer(id, 'p1')).toBe('INVALID_ANSWER');
      expect(table.answer(id, ['что-то'], undefined, true)).toBe('NO_JOKER');
    }
  });

  it('nobody sees what the others write', () => {
    const table = writing();
    table.answer('p2', [factOf('p2')]);
    for (const id of ['p1', 'p3', null]) expect(JSON.stringify(table.view(id))).not.toContain(factOf('p2'));
    expect(card(table, 'p2').entry).toMatchObject({ texts: [factOf('p2')], ready: true });
  });

  it('another topic: anybody, once a trip, in the first ten seconds; everybody begins anew', () => {
    const table = writing();
    const { text } = card(table);
    table.answer('p1', [factOf('p1')]);
    expect(card(table, 'p3').swapUntil).toBe(table.now + 10_000);
    expect(table.swap('p3')).toBe('ok');
    expect(card(table)).toMatchObject({ swapped: true, entry: { texts: [''] }, answered: { count: 0 } });
    expect(card(table).text).not.toBe(text);
    expect(table.swap('p3')).toBe('SWAP_USED');
    table.answerAll();
    expect(card(table, 'p2').swapUntil).toBeNull();
    expect(table.swap('p2')).toBe('SWAP_OVER');
  });

  it('a draft counts when the time is over; whoever has written nothing only guesses', () => {
    const table = writing(5);
    table.answer('p1', [factOf('p1')]);
    table.answer('p2', [factOf('p2')]);
    table.send('p3', { type: 'draft', step: table.trip.step.id, texts: [factOf('p3')] });
    table.wait(60_000);
    expect(data(table).turns.map(({ authorId }) => authorId).sort()).toEqual(['p1', 'p2', 'p3']);
    // Who has not written is no secret worth telling: their names are among the others.
    expect(card(table, 'p1').candidates).toEqual(['p2', 'p3', 'p4', 'p5']);
    const guesser = 'p4';
    expect(table.answer(guesser, authorOf(table))).toBe('ok');
  });

  it.each([0, 2])('%i facts are too few: a word about it, no points, and on', (count) => {
    const table = guessing(4, {}, {}, ['p1', 'p2'].slice(0, count));
    expect(step(table).kind).toBe('reveal');
    for (const id of everybody(table)) {
      expect(card(table, id)).toMatchObject({ entry: null, turn: null, candidates: [], outcome: null });
      expect(JSON.stringify(table.view(id))).not.toContain('конец');
    }
    const { scores } = table.trip;
    table.next();
    expect(step(table).kind).toBe('table');
    expect(table.trip.scores).toEqual(scores);
  });
});

describe('who is the author', () => {
  it.each([4, 7, 10])('%i players: nobody but the author is told before the reveal, nor by the counter', (players) => {
    const table = guessing(players);
    for (let turn = 1; turn <= Math.min(players, 6); turn++) {
      const author = authorOf(table);
      expect(card(table, author).turn).toMatchObject({ number: turn, total: Math.min(players, 6), fact: factOf(author), isMine: true });
      const [first, ...rest] = guessersOf(table);
      table.answer(author, first!);
      expect(card(table).answered).toEqual({ count: 1, total: players });
      table.answer(first!, rest[0]!);
      for (const id of [...guessersOf(table), null]) {
        const seen = card(table, id);
        expect(seen).toMatchObject({ turn: { fact: factOf(author), isMine: false }, outcome: null, points: null });
        expect(seen.mine).toBe(id === first ? rest[0] : null);
        // All that is sent about this card: nothing else could tell.
        expect(Object.keys(seen).sort()).toEqual(Object.keys(card(table, author)).sort());
        expect(JSON.stringify(seen)).not.toMatch(/author/i);
      }
      // Nor the facts that are still to come.
      for (const viewer of everybody(table)) {
        for (const { fact } of data(table).turns.slice(turn)) expect(JSON.stringify(table.view(viewer))).not.toContain(fact);
      }
      for (const id of rest) table.answer(id, author);
      expect(card(table).outcome!.authorId).toBe(author);
      table.next();
    }
    expect(step(table).kind).toBe('table');
  });

  it('everybody can be named but oneself; names in the order of the room', () => {
    const table = guessing();
    for (const id of table.ids) {
      expect(card(table, id).candidates).toEqual(table.ids.filter((other) => other !== id));
      expect(table.answer(id, id)).toBe('INVALID_ANSWER');
      expect(table.answer(id, 'nobody')).toBe('INVALID_ANSWER');
      expect(table.answer(id, 0)).toBe('INVALID_ANSWER');
    }
  });

  it('the time: 25 seconds, more when there are more than six names', () => {
    const seconds = (players: number) => step(guessing(players)).durationMs! / 1000;
    expect([4, 7, 8, 10].map(seconds)).toEqual([25, 25, 27, 31]);
  });

  it('the facts do not come in the order of the players', () => {
    const orders = new Set(Array.from({ length: 10 }, (_, seed) => data(guessing(4, {}, {}, undefined, seed + 1)).turns.map(({ authorId }) => authorId).join()));
    expect(orders.size).toBeGreaterThan(3);
  });
});

describe('the points', () => {
  it('all authors found: 1500 in all; the author’s own answer counts for nothing', () => {
    const table = guessing();
    const before = table.trip.scores;
    const gained = (id: string) => (table.trip.scores[id] ?? 0) - (before[id] ?? 0);
    for (let turn = 1; turn <= 4; turn++) {
      const author = authorOf(table);
      allRight(table);
      expect(card(table).points).toEqual(Object.fromEntries(table.ids.map((id) => [id, id === author ? 0 : 500])));
      expect(card(table).outcome!.choices).not.toHaveProperty(author);
      expect(Object.values(card(table).outcome!.counts).reduce((a, b) => a + b)).toBe(3);
      table.next();
    }
    for (const id of table.ids) expect(gained(id)).toBe(1500);
  });

  it('the author gets up to 500 by the share of those who are wrong, and a line if everybody is', () => {
    const table = guessing(5);
    const author = authorOf(table);
    const [a, b, c, d] = guessersOf(table) as [string, string, string, string];
    const tallies = table.trip.tallies;
    table.answer(author, a);
    table.answer(a, author);
    table.answer(b, a);
    table.answer(c, a);
    table.answer(d, a);
    expect(card(table).points).toMatchObject({ [author]: 400, [b]: 0 });
    expect(card(table).points![a]).toBeGreaterThan(0);
    expect(card(table).outcome).toMatchObject({ counts: { [a]: 3, [author]: 1 }, choices: { [a]: author, [b]: a, [c]: a, [d]: a } });
    const more = (id: string, what: 'truths' | 'fooled') => table.trip.tallies[id]![what] - (tallies[id]?.[what] ?? 0);
    expect([more(author, 'fooled'), more(a, 'truths'), more(b, 'truths')]).toEqual([3, 1, 0]);
    table.next();
    const next = authorOf(table);
    const guessers = guessersOf(table);
    table.answer(next, guessers[0]!);
    for (const id of guessers) table.answer(id, guessers.find((other) => other !== id)!);
    expect(card(table).points![next]).toBe(500);
    expect(content.lines.whose_wrong).toContain(table.view().game.line);
  });

  it('seven players or more: six facts, no points for the authors, the rest are never seen', () => {
    const table = guessing(9);
    const authors = data(table).turns.map(({ authorId }) => authorId);
    expect(new Set(authors).size).toBe(6);
    const others = table.ids.filter((id) => !authors.includes(id));
    while (step(table).kind !== 'table') {
      const author = authorOf(table);
      const guessers = guessersOf(table);
      table.answer(author, guessers[0]!);
      for (const id of guessers) table.answer(id, guessers.find((other) => other !== id)!);
      expect(card(table).points![author]).toBe(0);
      for (const viewer of everybody(table)) for (const id of others) expect(JSON.stringify(table.view(viewer))).not.toContain(factOf(id));
      table.next();
    }
  });

  it('two have written the same: either name is right', () => {
    const table = guessing(4, {}, { p1: 'Потерялся в метро', p2: 'потерялся в метро!' });
    const twins = ['p1', 'p2'];
    for (let turn = 1; turn <= 4; turn++) {
      const author = authorOf(table);
      const other = twins.find((id) => id !== author)!;
      if (twins.includes(author)) {
        table.answer(author, 'p3');
        table.answer(other, author);
        table.answer('p3', other);
        table.answer('p4', author);
        expect(card(table).outcome).toMatchObject({ authorId: author, same: [other] });
        expect(card(table).points).toEqual({ [author]: 0, [other]: 500, p3: 500, p4: 500 });
      } else {
        allRight(table);
        expect(card(table).outcome!.same).toEqual([]);
      }
      table.next();
    }
  });

  it('anonymous votes: how many, not who; everybody only their own points', () => {
    const table = guessing(4, { anonymous: true });
    allRight(table);
    for (const id of table.ids) {
      expect(card(table, id).outcome).toMatchObject({ choices: null, counts: { [authorOf(table)]: 3 } });
      expect(Object.keys(card(table, id).points!)).toEqual([id]);
    }
  });
});

describe('somebody is gone', () => {
  it('an author who leaves while they write: what is sent stays in the game, a draft does not', () => {
    for (const isSent of [true, false]) {
      const table = writing(5);
      if (isSent) table.answer('p5', [factOf('p5')]);
      else table.send('p5', { type: 'draft', step: table.trip.step.id, texts: [factOf('p5')] });
      table.leave('p5');
      expect(card(table).answered.total).toBe(4);
      for (const id of table.ids) table.answer(id, [factOf(id)]);
      expect(data(table).turns.some(({ authorId }) => authorId === 'p5')).toBe(isSent);
      // Not a name to choose from if it can't be the answer.
      expect(card(table, 'p1').candidates.includes('p5')).toBe(isSent);
    }
  });

  it('an author who leaves later can still be found, and nobody waits for them', () => {
    const table = guessing(5);
    const author = authorOf(table);
    table.leave(author);
    expect(step(table).kind).toBe('choice');
    expect(card(table).answered).toEqual({ count: 0, total: 4 });
    for (const id of table.ids) table.answer(id, author);
    expect(card(table).outcome).toMatchObject({ authorId: author, counts: { [author]: 4 } });
  });

  it('whoever leaves on the reveal is still on it; the next fact does not wait for them', () => {
    const table = guessing(5);
    allRight(table);
    const { outcome } = card(table);
    table.leave(guessersOf(table)[0]!);
    expect(card(table).outcome).toEqual(outcome);
    table.next(table.ids[0]);
    expect(card(table).answered).toEqual({ count: 0, total: 4 });
  });

  it('a lost phone is not waited for longer than usual', () => {
    const table = guessing();
    const [lost, ...rest] = guessersOf(table);
    table.answer(authorOf(table), rest[0]!);
    for (const id of rest) table.answer(id, authorOf(table));
    expect(step(table).kind).toBe('choice');
    table.drop(lost!);
    table.wait(15_000);
    expect(step(table).kind).toBe('reveal');
  });
});

it('whole trips of three to ten, on every length: every card is played', () => {
  for (const length of ['short', 'normal', 'long'] as const) {
    for (let players = 3; players <= 10; players++) {
      const table = new Table(players, { length }, players);
      table.start();
      const cards = table.trip.plan.flatMap((stop) => stop.cards).length;
      table.finish();
      expect(table.view().game.results).toMatchObject({ early: false, cards });
    }
  }
});
