// The final of a trip, "two truths and a lie": who writes what, whose turn is when, the points, the secret.
import { describe, expect, it } from 'vitest';
import type { WhoFinalCard, WhoSettings } from '@party/shared';
import type { FinalData } from './cards/twoTruths.js';
import { share } from './scoring.js';
import { content, Table } from './table.fixture.js';

const isFinal = (table: Table) => table.trip.plan[table.trip.position.stop]!.id === 'final';
function intro(players = 4, settings: Partial<WhoSettings> = {}, seed = 1): Table {
  const table = new Table(players, { length: 'short', jokes: false, whose: false, heroTruth: false, ...settings }, seed);
  expect(table.start()).toBe('ok');
  table.playUntil(() => isFinal(table));
  return table;
}
function writing(...args: Parameters<typeof intro>): Table {
  const table = intro(...args);
  table.next(table.ids[0]);
  return table;
}
function guessing(...args: Parameters<typeof intro>): Table {
  const table = writing(...args);
  table.answerAll();
  return table;
}
const card = (table: Table, id: string | null = 'p1') => table.view(id).game.trip!.card as WhoFinalCard;
const data = (table: Table) => table.trip.current!.data as FinalData;
const step = (table: Table) => table.view().game.trip!.step;
const authorOf = (table: Table) => card(table).turn!.authorId;
const lieAt = (table: Table) => data(table).turns[data(table).at]!.statements.findIndex(({ isLie }) => isLie);
const othersOf = (table: Table) => table.ids.filter((id) => id !== authorOf(table));

describe('how a trip ends', () => {
  it('after the table of the last stop: the final with its line, then the results at once', () => {
    const table = intro();
    expect(table.view().game.trip).toMatchObject({ stop: { isFinal: true, title: null, total: 2, times: 1 }, intro: null, step: { kind: 'intro' } });
    expect(content.lines.final_start).toContain(table.view().game.line);
    const kinds: string[] = [];
    while (table.view().phase === 'playing') {
      kinds.push(step(table).kind);
      if (step(table).kind === 'choice') table.answerAll();
      else expect(table.next()).toBe('ok');
    }
    expect(kinds).toEqual(['intro', 'choice', ...Array.from({ length: 4 }, () => ['choice', 'reveal']).flat()]);
    expect(table.view().game.results).toMatchObject({ early: false, stops: 2, cards: 11 });
    expect(table.room.game.memory.seenStops).not.toContain('final');
    expect(table.room.game.memory.seenCards).not.toContain('final');
  });

  it('with the final the last stop counts once and has jokers; without it, twice and none', () => {
    for (const final of [true, false]) {
      const table = new Table(4, { length: 'short', jokes: false, whose: false, final });
      table.start();
      table.playUntil((trip) => trip.position.stop === 1 && trip.step.kind === 'choice');
      expect(table.view().game.trip!.stop).toMatchObject({ times: final ? 1 : 2, number: 2, total: 2, isFinal: false });
      expect(table.view().game.trip!.card!.joker).toEqual(final ? { left: 2, mine: false } : null);
      table.finish();
      expect(table.view().game.results).toMatchObject({ stops: 2, cards: final ? 11 : 10 });
    }
  });

  it('is only the trip’s; the setting is on or off', () => {
    for (const program of ['jokes', 'lies'] as const) {
      const table = new Table(3, { program });
      table.start();
      expect(table.trip.plan.map(({ id }) => id)).not.toContain('final');
    }
    expect(new Table().change({ final: 1 })).toBe('INVALID_SETTINGS');
  });
});

describe('writing', () => {
  it('three texts of 80 characters in 100 seconds, no two the same, no jokers', () => {
    const table = writing();
    expect(step(table).durationMs).toBe(100_000);
    expect(card(table)).toMatchObject({ entry: { texts: ['', '', ''], maxLength: 80 }, turn: null, outcome: null, watching: null, joker: null, swapUntil: null });
    for (const bad of [['a', 'b'], ['a', '', 'c'], ['a', 'b', 'x'.repeat(81)], ['Кот', 'b', 'кот!'], ['Кот', 'кот', 'c'], ['a', 'кот', 'Кот'], 'a', 1]) {
      expect(table.answer('p1', bad as string[]), JSON.stringify(bad)).toBe('INVALID_ANSWER');
    }
    expect(table.answer('p1', ['a', 'b', 'c'], undefined, true)).toBe('NO_JOKER');
    expect(table.answer('p1', ['a', 'b', 'c'])).toBe('ok');
    expect(card(table)).toMatchObject({ entry: { ready: true }, answered: { count: 1, total: 4 } });
  });

  it('the time is over: a lie and one truth are enough, less is not, and those only guess', () => {
    const table = writing(5);
    const { id } = table.trip.step;
    const type = (player: string, texts: string[]) => expect(table.send(player, { type: 'draft', step: id, texts })).toBe('ok');
    type('p1', ['одна правда', '', 'ложь']);
    type('p2', ['правда', 'ещё правда', '']);
    type('p3', ['', '', 'ложь']);
    type('p4', ['то же самое', 'другое', 'То же самое!']);
    table.wait(100_000);
    const shown = data(table).turns.map(({ authorId, statements }) => [authorId, statements.map(({ text }) => text).sort()]);
    expect(Object.fromEntries(shown)).toEqual({ p1: ['ложь', 'одна правда'], p4: ['То же самое!', 'другое'] });
    expect(card(table, 'p5').turn).toMatchObject({ number: 1, total: 2 });
    expect(card(table).answered.total).toBe(4);
  });

  it('nobody has written: nothing to look for, then the results', () => {
    const table = writing();
    table.wait(100_000);
    expect(step(table).kind).toBe('reveal');
    expect(card(table)).toMatchObject({ turn: null, outcome: null, points: {} });
    table.next();
    expect(table.view().game.results).toMatchObject({ early: false });
  });
});

describe('the turns', () => {
  it('from the last place to the first', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const table = new Table(5, { length: 'short', jokes: false }, seed);
      table.start();
      // The higher the number of a player, the more often they answer: the points are not the same.
      for (let turn = 0; !isFinal(table); turn++) {
        if (step(table).kind === 'choice') {
          const { id } = table.trip.step;
          for (const [i, player] of table.ids.entries()) if (i >= turn % 5) table.answer(player, table.someAnswer(player)!, id);
          if (table.trip.step.id === id) table.wait(60_000);
        } else table.next();
      }
      const before = { ...table.trip.scores };
      table.next();
      table.answerAll();
      const points = data(table).turns.map(({ authorId }) => before[authorId] ?? 0);
      expect(points).toEqual(points.toSorted((a, b) => a - b));
      expect(points).toHaveLength(5);
      expect(new Set(points).size).toBeGreaterThan(2);
    }
  });

  it('the lie may stand anywhere', () => {
    const places = new Set<number>();
    for (let seed = 1; seed <= 20; seed++) places.add(lieAt(guessing(3, {}, seed)));
    expect([...places].sort()).toEqual([0, 1, 2]);
  });

  it.each([[3, 25], [6, 25], [7, 18], [10, 18]])('%i players: %i seconds for each', (players, seconds) => {
    expect(step(guessing(players)).durationMs).toBe(seconds * 1000);
  });

  it('the author does not choose and is not waited for', () => {
    const table = guessing();
    expect(card(table).answered).toEqual({ count: 0, total: 3 });
    expect(table.answer(authorOf(table), 0)).toBe('INVALID_ANSWER');
    for (const bad of [3, -1, 0.5, '0', ['x']]) expect(table.answer(othersOf(table)[0]!, bad as number)).toBe('INVALID_ANSWER');
  });

  it('an author who has left is passed over, now or later; the last of them, and there is nothing more', () => {
    const table = guessing(6);
    const order = data(table).turns.map(({ authorId }) => authorId);
    table.answer(order[5]!, 0);
    table.leave(order[0]!);
    expect(authorOf(table)).toBe(order[1]);
    expect(card(table)).toMatchObject({ mine: null, answered: { count: 0, total: 4 } });
    expect(step(table).durationMs).toBe(25_000);
    table.leave(order[2]!);
    table.answerAll();
    table.next(table.ids[0]);
    expect(authorOf(table)).toBe(order[3]);
    table.answerAll();
    // Gone while everybody looks at their own reveal: it stays.
    table.leave(order[3]!);
    expect(authorOf(table)).toBe(order[3]);
    expect(card(table).outcome).not.toBeNull();
  });

  it('the last author has left before their turn: the results come after the one before', () => {
    const table = guessing(4);
    const order = data(table).turns.map(({ authorId }) => authorId);
    table.leave(order[3]!);
    table.playUntil((trip) => trip.step.kind === 'reveal' && (trip.current!.data as FinalData).at === 2);
    table.next(table.ids[0]);
    expect(table.view(order[0]).phase).toBe('results');
  });

  it('the last author leaves in the middle: nothing more to look for', () => {
    const table = guessing(4);
    const order = data(table).turns.map(({ authorId }) => authorId);
    table.playUntil((trip) => trip.step.kind === 'choice' && (trip.current!.data as FinalData).at === 3);
    table.leave(order[3]!);
    expect(step(table).kind).toBe('reveal');
    expect(card(table, order[0]).turn).toBeNull();
    table.next(table.ids[0]);
    expect(table.view(order[0]).game.results).toMatchObject({ early: false });
  });
});

describe('the points', () => {
  it.each([['short', 2000, 1000], ['normal', 3000, 1500], ['long', 4500, 2250]] as const)('%s: %i for every lie, %i for fooling everybody', (length, found, fooling) => {
    // p1 finds every lie and is believed by all; the others are always wrong.
    const table = writing(4, { length, facts: false });
    const before = { ...table.trip.scores };
    table.answerAll();
    while (table.view().phase === 'playing') {
      if (step(table).kind === 'choice') {
        const { id } = table.trip.step;
        const lie = lieAt(table);
        for (const player of othersOf(table)) table.answer(player, player === 'p1' ? lie : (lie + 1) % 3, id);
      }
      if (step(table).kind === 'reveal') {
        const { points, turn } = card(table);
        // p1 has found it: two of the three are fooled.
        const got = turn!.authorId === 'p1' ? fooling : Math.round((fooling * 2) / 3 / 50) * 50;
        expect(points![turn!.authorId]).toBe(got);
      }
      const { scores } = table.trip;
      table.next();
      if (table.view().phase === 'results') expect(scores.p1! - before.p1!).toBe(3 * share(found, 1, 3) + fooling); // rounded for each lie
    }
  });

  it('count for the titles: lies found and people fooled', () => {
    const table = guessing(4);
    const author = authorOf(table);
    const [a, b, c] = othersOf(table) as [string, string, string];
    const lie = lieAt(table);
    const was = table.trip.tallies;
    table.answer(a, lie);
    table.answer(b, (lie + 1) % 3);
    table.answer(c, (lie + 1) % 3);
    const more = (id: string, what: 'truths' | 'fooled') => table.trip.tallies[id]![what] - (was[id]?.[what] ?? 0);
    expect([more(a, 'truths'), more(b, 'truths'), more(author, 'fooled')]).toEqual([1, 0, 2]);
    // Two of three: almost everybody.
    const lines = content.lines.lie_success.map((line) => line.replaceAll('{name}', table.trip.names[author]!));
    expect(lines).toContain(table.view().game.line);
  });
});

describe('the lie is a secret', () => {
  const watchers = (table: Table) => [...othersOf(table), null];

  it('no phone is told which it is or who has chosen what; only the author watches', () => {
    const table = guessing();
    const [first] = othersOf(table);
    table.answer(first!, 1);
    for (const id of watchers(table)) {
      expect(card(table, id)).toMatchObject({ watching: null, outcome: null, points: null });
      expect(JSON.stringify(table.view(id))).not.toMatch(/isLie|"lie"|places/);
    }
    // Those whose turn is still to come: their texts are nowhere.
    const later = data(table).turns[1]!.authorId;
    expect(JSON.stringify(table.view(authorOf(table)))).not.toContain(`truth of ${later}`);
    expect(card(table, authorOf(table)).watching).toEqual({ counts: [0, 1, 0], choices: { [first!]: 1 } });
  });

  it('while they write nobody sees what the others write', () => {
    const table = writing();
    table.answer('p2', ['секрет один', 'секрет два', 'секрет три']);
    for (const id of ['p1', 'p3', 'p4', null]) expect(JSON.stringify(table.view(id))).not.toContain('секрет');
  });

  it('anonymous votes: only how many, and only one’s own points', () => {
    const table = guessing(4, { anonymous: true });
    const [first] = othersOf(table);
    table.answer(first!, 1);
    expect(card(table, authorOf(table)).watching).toEqual({ counts: [0, 1, 0], choices: null });
    table.answerAll();
    expect(step(table).kind).toBe('reveal');
    for (const id of table.ids) {
      expect(card(table, id).outcome!.choices).toBeNull();
      expect(Object.keys(card(table, id).points!)).toEqual([id]);
    }
  });
});
