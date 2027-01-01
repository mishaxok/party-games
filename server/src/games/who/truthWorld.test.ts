// "Truth or nonsense": lies, options, points; and what a phone must not know before the reveal.
import { describe, expect, it } from 'vitest';
import type { WhoSettings, WhoTruthCard } from '@party/shared';
import { bluffHappenings, bluffPoints, isTruth, optionsOf, type Option } from './bluffs.js';
import type { TruthData } from './cards/truthWorld.js';
import { content, seeded, Table } from './table.fixture.js';
import { normalizeForDisplay } from './text.js';

function writing(players = 4, settings: Partial<WhoSettings> = {}): Table {
  const table = new Table(players, { whose: false, final: false, ...settings }); // at the last stop, which counts double
  expect(table.start()).toBe('ok');
  table.toCard('truthWorld');
  return table;
}
const card = (table: Table, id: string | null = 'p1') => table.view(id).game.trip!.card as WhoTruthCard;
const data = (table: Table) => table.trip.current!.data as TruthData;
const step = (table: Table) => table.view().game.trip!.step;
const at = (table: Table, text: string) => card(table).options!.indexOf(text);
const truthAt = (table: Table) => data(table).options.findIndex(({ isTrue }) => isTrue);
/** Everybody writes "lie of p1"… */
function choosing(players = 4, settings: Partial<WhoSettings> = {}): Table {
  const table = writing(players, settings);
  table.answerAll();
  return table;
}

describe('the lies', () => {
  it('a real fact with a gap, a minute for a lie of 40 characters', () => {
    const table = writing();
    const fact = content.facts.find(({ text }) => text === card(table).text)!;
    expect(card(table)).toMatchObject({ hint: fact.hint, entry: { texts: [''], maxLength: 40 }, options: null, own: null, knew: false, joker: null, swapUntil: null, outcome: null });
    expect(step(table).durationMs).toBe(60_000);
    expect(table.answer('p1', ['x'.repeat(41)])).toBe('INVALID_ANSWER');
    expect(table.answer('p1', [' '])).toBe('INVALID_ANSWER');
    expect(table.answer('p1', 0)).toBe('INVALID_ANSWER');
  });

  it('whoever writes the truth is told, nobody else is, and has a lie to write still', () => {
    const table = writing();
    const { truth } = data(table).fact!;
    const before = JSON.stringify(table.view('p2'));
    expect(table.answer('p1', [truth.toUpperCase() + '.'])).toBe('ok');
    expect(card(table)).toMatchObject({ knew: true, entry: { ready: false }, answered: { count: 0 } });
    expect(JSON.stringify(table.view('p2'))).toBe(before);
    expect(table.answer('p1', ['ложь'])).toBe('ok');
    expect(card(table)).toMatchObject({ entry: { ready: true }, answered: { count: 1 } });
  });

  it('a truth that stays in the draft is no lie, a real draft is one', () => {
    const table = writing();
    const { id } = table.trip.step;
    table.send('p1', { type: 'draft', step: id, texts: [data(table).fact!.truth] });
    expect(card(table).knew).toBe(false);
    table.send('p2', { type: 'draft', step: id, texts: ['не дописано'] });
    table.wait(60_000);
    const { options } = data(table);
    expect(options.filter(({ isTrue }) => isTrue)).toHaveLength(1);
    expect(options.flatMap(({ authors }) => authors)).toEqual(['p2']);
    expect(at(table, 'не дописано')).not.toBe(-1);
    // The game has added lies of its own; those who wrote nothing choose too.
    expect(options).toHaveLength(5);
    expect(card(table).answered).toEqual({ count: 0, total: 4 });
  });
});

describe('the options', () => {
  const fact = { truth: 'Страусов Эму.', accept: ['эму'], decoys: ['кенгуру', 'верблюдов', 'попугаев'] };
  const places = (n: number, seed = 1) => Array.from({ length: n }, (_, i) => [seeded(seed + i)(), i] as const).sort(([a], [b]) => a - b).map(([, i]) => i);
  const written = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`p${i}`, `${'абвгдежзик'[i]!.repeat(6)}`]));

  it.each([[1, 5], [2, 5], [3, 5], [4, 5], [5, 6], [10, 11]])('%i lies: %i options', (lies, total) => {
    const texts = written(lies);
    expect(optionsOf(fact, Object.keys(texts), texts, places(lies + 4))).toHaveLength(total);
  });
  it('nobody has written: the truth and the lies of the game', () => {
    expect(optionsOf(fact, ['p0', 'p1'], {}, places(6))).toHaveLength(4);
  });
  it('all look alike', () => {
    const options = optionsOf(fact, ['a'], { a: '«Диких КРОЛИКОВ».' }, places(5));
    for (const { text } of options) expect(text).toBe(normalizeForDisplay(text));
    expect(options.map(({ text }) => text)).toContain('страусов эму');
  });
  it('the same lies are one option of two authors; a lie like the game’s own replaces it', () => {
    const options = optionsOf(fact, ['a', 'b', 'c'], { a: 'Кроликов', b: 'кроликоф', c: 'Кенгуру!' }, places(7));
    expect(options.find(({ authors }) => authors.length === 2)).toMatchObject({ text: 'кроликов', authors: ['a', 'b'] });
    expect(options.filter(({ text }) => text.startsWith('кенгуру'))).toEqual([{ text: expect.any(String), authors: ['c'], isTrue: false }]);
    expect(options).toHaveLength(5);
  });
  it('other ways to write the truth are the truth, a typo away too', () => {
    for (const text of ['ЭМУ', 'страусов эму', 'страусав эму']) expect(isTruth(fact, text)).toBe(true);
    expect(isTruth(fact, 'страусят')).toBe(false);
  });
  it('the truth may stand anywhere, and so may everybody’s lie', () => {
    const [truths, firsts] = [new Set<number>(), new Set<number>()];
    for (let seed = 0; seed < 60; seed++) {
      const table = new Table(4, { jokes: false }, seed + 1);
      table.start();
      table.toCard('truthWorld');
      table.answerAll();
      truths.add(truthAt(table));
      firsts.add(card(table).own!);
    }
    expect([...truths].sort()).toEqual([0, 1, 2, 3, 4]);
    expect([...firsts].sort()).toEqual([0, 1, 2, 3, 4]);
  });
});

describe('looking for the truth', () => {
  it('35 seconds, and two more for every option after the sixth', () => {
    expect(step(choosing(4))).toMatchObject({ kind: 'choice', durationMs: 35_000 });
    expect(step(choosing(5)).durationMs).toBe(35_000);
    expect(step(choosing(10)).durationMs).toBe(45_000);
  });

  it('one’s own lie is seen but can’t be chosen; the choice can be changed', () => {
    const table = choosing();
    const { own } = card(table);
    expect(card(table).options![own!]).toBe('lie of p1');
    expect(table.answer('p1', own!)).toBe('INVALID_ANSWER');
    for (const bad of [5, -1, 0.5, '0', ['0']]) expect(table.answer('p1', bad as number)).toBe('INVALID_ANSWER');
    expect(table.answer('p1', at(table, 'lie of p2'))).toBe('ok');
    expect(table.answer('p1', truthAt(table))).toBe('ok');
    expect(card(table)).toMatchObject({ mine: truthAt(table), answered: { count: 1, total: 4 } });
  });

  it('nobody knows the truth or an author before the reveal', () => {
    const table = choosing();
    table.answer('p2', truthAt(table));
    for (const id of ['p1', null]) {
      const seen = card(table, id);
      expect(seen.outcome).toBeNull();
      expect(seen.points).toBeNull();
      expect(JSON.stringify(table.view(id))).not.toMatch(/isTrue|authors|decoys|accept|places|truth"|source|dealtTo/);
    }
    expect(card(table, null)).toMatchObject({ own: null, mine: null });
  });

  it('the reveal: who has written what, who has believed it, the points', () => {
    const table = choosing();
    const { truths } = table.trip.tallies.p1!;
    table.answer('p1', truthAt(table));
    for (const id of ['p2', 'p3', 'p4']) table.answer(id, at(table, 'lie of p1'));
    const { outcome, points } = card(table, 'p2');
    expect(outcome!.truth).toBe(truthAt(table));
    expect(outcome!.authors[at(table, 'lie of p1')]).toEqual(['p1']);
    expect(outcome!.counts[at(table, 'lie of p1')]).toBe(3);
    // The last stop: twice as much.
    expect(points).toEqual({ p1: 5000, p2: 0, p3: 0, p4: 0 });
    expect(table.trip.tallies.p1).toMatchObject({ fooled: 3, truths: truths + 1 });
    expect(content.lines.lie_success.map((line) => line.replace('{name}', 'P1'))).toContain(table.view().game.line);
    expect(table.next()).toBe('ok');
    expect(step(table).kind).toBe('table');
  });

  it('anonymous votes: only how many, and only one’s own points', () => {
    const table = choosing(4, { anonymous: true });
    table.answer('p1', truthAt(table));
    for (const id of ['p2', 'p3', 'p4']) table.answer(id, at(table, 'lie of p1'));
    expect(card(table, 'p2').outcome).toMatchObject({ choices: null, authors: expect.any(Array), counts: expect.any(Array) });
    expect(card(table, 'p2').points).toEqual({ p2: 0 });
    expect(card(table, 'p1').points).toEqual({ p1: 5000 });
  });

  it('somebody leaves: while writing their lie goes too, later it stays and nobody waits', () => {
    const table = writing(5);
    table.answer('p5', ['gone']);
    table.leave('p5');
    table.answerAll();
    expect(card(table).options).not.toContain('gone');
    table.answer('p1', at(table, 'lie of p4'));
    table.answer('p2', at(table, 'lie of p4'));
    table.leave('p4');
    expect(card(table).options).toContain('lie of p4');
    table.answer('p3', truthAt(table));
    expect(step(table).kind).toBe('reveal');
    expect(card(table).outcome!.counts[at(table, 'lie of p4')]).toBe(2);
  });
});

describe('points and lines', () => {
  const options: Option[] = [
    { text: 'truth', isTrue: true, authors: [] },
    { text: 'one', isTrue: false, authors: ['a'] },
    { text: 'two', isTrue: false, authors: ['b', 'c'] },
    { text: 'game', isTrue: false, authors: [] },
  ];
  const events = (choices: Record<string, number>) => bluffHappenings(options, choices, (id) => id.toUpperCase()).map(({ event, name }) => [event, name]);

  it('a lie is worth its share of those who could believe it', () => {
    // "two": of a and d, one has believed; both authors get it all.
    expect(bluffPoints(options, { a: 2, b: 0, c: 1, d: 0 })).toEqual({ a: 500, b: 1750, c: 750, d: 1000 });
  });
  it('whoever has not answered gets nothing for the truth and doesn’t count for the lies', () => {
    expect(bluffPoints(options, { b: 1 })).toEqual({ a: 1500, b: 0, c: 0 });
  });
  it('the truth nobody has found, a lie almost everybody has believed, lies nobody has', () => {
    expect(events({ b: 1, c: 1, d: 3 })).toEqual([['truth_nobody', null], ['lie_success', 'A']]);
    expect(events({ a: 2, d: 2, b: 0 })).toEqual([['lie_success', null]]);
    expect(events({ a: 0, b: 3, c: 0 })).toEqual([['lie_failed', null]]);
    expect(events({ a: 0, b: 1, c: 0, d: 0 })).toEqual([]);
    expect(events({ a: 3 })).toEqual([]);
  });
});
