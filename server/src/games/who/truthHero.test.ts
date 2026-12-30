// "The truth about the hero": who writes what, who sees what, the points; and when there is no truth.
import { describe, expect, it } from 'vitest';
import type { WhoHeroTruthCard, WhoSettings } from '@party/shared';
import type { HeroTruthData } from './cards/truthHero.js';
import { buildPlan } from './plan.js';
import { defaultSettings } from './settings.js';
import { content, seeded, Table } from './table.fixture.js';

function writing(players = 4, settings: Partial<WhoSettings> = {}, seed = 1): Table {
  const table = new Table(players, { jokes: false, whose: false, facts: false, ...settings }, seed);
  expect(table.start()).toBe('ok');
  table.toCard('truthHero');
  return table;
}
const card = (table: Table, id: string | null = 'p1') => table.view(id).game.trip!.card as WhoHeroTruthCard;
const data = (table: Table) => table.trip.current!.data as HeroTruthData;
const step = (table: Table) => table.view().game.trip!.step;
const heroOf = (table: Table) => card(table).heroId;
const liarsOf = (table: Table) => table.ids.filter((id) => id !== heroOf(table));
const at = (table: Table, text: string) => data(table).options.findIndex((option) => option.text === text);
const TRUTH = 'настоящая правда';

/** Everybody has written; `lies` in the order of the liars, the rest write their own. */
function choosing(players = 4, settings: Partial<WhoSettings> = {}, lies: string[] = []): Table {
  const table = writing(players, settings);
  const { id } = table.trip.step;
  table.answer(heroOf(table), [TRUTH], id);
  for (const [i, liar] of liarsOf(table).entries()) table.answer(liar, [lies[i] ?? `выдумка ${'абвгдежзи'[i]!.repeat(6)}`], id);
  expect(data(table).writing).toBeNull();
  return table;
}

describe('where it is on a trip', () => {
  const planOf = (settings: Partial<WhoSettings>, players: number, seed = 1) =>
    buildPlan(content, { ...defaultSettings(), ...settings }, { seenCards: [], seenStops: [] }, seeded(seed), players);

  it.each([
    ['short', 4, []], ['normal', 4, [2]], ['long', 10, [2]], ['short', 3, [1]], ['normal', 3, [1, 4]], ['long', 3, [1, 4]],
  ] as const)('%s, %i players: the last card of the stops %j', (length, players, stops) => {
    for (const level of [0, 1, 2] as const) {
      for (let seed = 1; seed <= 20; seed++) {
        const plan = planOf({ length, level }, players, seed);
        // With parents it comes again instead of "out of context".
        const expected = level === 0 && length === 'long' && players > 3 ? [...stops, 6] : stops;
        expect(plan.flatMap(({ cards }, i) => (cards.at(-1)!.type === 'truthHero' ? [i + 1] : []))).toEqual(expected);
        expect(plan.flatMap(({ cards }) => cards).filter(({ type }) => type === 'truthHero')).toHaveLength(expected.length);
      }
    }
    const without = planOf({ length, heroTruth: false }, players);
    expect(without.flatMap(({ cards }) => cards.map(({ type }) => type))).not.toContain('truthHero');
  });
  it('the setting is on or off, nothing else', () => {
    const table = new Table();
    expect(table.change({ heroTruth: 'no' })).toBe('INVALID_SETTINGS');
    expect(table.change({ heroTruth: false })).toBe('ok');
    expect(table.view().game.settings.heroTruth).toBe(false);
  });
});

describe('writing', () => {
  it('the hero and the others write at the same time, a minute, 40 characters; no jokers', () => {
    const table = writing();
    expect(step(table).durationMs).toBe(60_000);
    expect(card(table).text).toContain(table.trip.names[heroOf(table)]);
    for (const id of table.ids) {
      expect(card(table, id)).toMatchObject({ entry: { texts: [''], ready: false, maxLength: 40 }, options: null, own: null, watching: null, outcome: null, joker: null, answered: { count: 0, total: 4 } });
      expect(table.answer(id, ['x'.repeat(41)])).toBe('INVALID_ANSWER');
      expect(table.answer(id, 0)).toBe('INVALID_ANSWER');
      expect(table.answer(id, ['что-то'], undefined, true)).toBe('NO_JOKER');
    }
  });

  it.each([3, 4, 5, 10])('%i players: at least five options, the truth among them', (players) => {
    const table = choosing(players);
    expect(card(table).options).toHaveLength(Math.max(5, players));
    expect(card(table).options).toContain(TRUTH);
  });

  it('a lie of the game that is the truth is left out', () => {
    const table = writing(3);
    const { decoys } = data(table).card;
    const { id } = table.trip.step;
    table.answer(heroOf(table), [decoys[0]!.toUpperCase()], id);
    for (const liar of liarsOf(table)) table.answer(liar, [`ложь ${liar}`], id);
    const options = card(table).options!;
    expect(new Set(options).size).toBe(options.length);
    expect(options.filter((text) => text === decoys[0]!.toLowerCase())).toHaveLength(1);
    expect(data(table).options.filter(({ isTrue }) => isTrue)).toHaveLength(1);
  });

  it('the hero’s draft is the truth when the time is over', () => {
    const table = writing();
    table.send(heroOf(table), { type: 'draft', step: table.trip.step.id, texts: ['не дописано'] });
    table.wait(60_000);
    expect(card(table).options).toContain('не дописано');
    expect(card(table).options).toHaveLength(4); // nobody has lied: the truth and three lies of the game
  });
});

describe('the truth is a secret', () => {
  it('no phone is told which option it is, or who has written what; only the hero watches', () => {
    const table = choosing(4);
    const hero = heroOf(table);
    const [first, second] = liarsOf(table);
    table.answer(first!, at(table, TRUTH));
    for (const id of [...liarsOf(table), null]) {
      expect(card(table, id)).toMatchObject({ watching: null, outcome: null, points: null });
      expect(JSON.stringify(table.view(id))).not.toMatch(/isTrue|matched":\[|authors/);
    }
    expect(card(table, first).mine).toBe(at(table, TRUTH));
    expect(card(table, second).mine).toBeNull();
    const { watching, own, entry } = card(table, hero);
    expect(own).toBe(at(table, TRUTH));
    expect(entry).toBeNull();
    expect(watching!.counts[own!]).toBe(1);
    expect(watching!.choices).toEqual({ [first!]: own });
  });

  it('while they write nobody sees what the others write', () => {
    const table = writing();
    const [liar] = liarsOf(table);
    table.answer(heroOf(table), [TRUTH]);
    for (const id of [...liarsOf(table), null]) expect(JSON.stringify(table.view(id))).not.toContain(TRUTH);
    table.answer(liar!, ['чудовищная ложь']);
    expect(JSON.stringify(table.view(heroOf(table)))).not.toContain('чудовищная ложь');
  });

  it('anonymous votes: the hero sees how many, not who; later everybody only their own points', () => {
    const table = choosing(4, { anonymous: true });
    const hero = heroOf(table);
    for (const id of liarsOf(table)) {
      expect(card(table, hero).watching!.choices).toBeNull();
      table.answer(id, at(table, TRUTH));
    }
    expect(step(table).kind).toBe('reveal');
    for (const id of table.ids) {
      expect(card(table, id).outcome!.choices).toBeNull();
      expect(Object.keys(card(table, id).points!)).toEqual([id]);
    }
    expect(card(table, hero).outcome!.counts[at(table, TRUTH)]).toBe(3);
  });
});

describe('looking for the truth', () => {
  it('the hero does not choose and nobody waits for them; one’s own lie can’t be chosen', () => {
    const table = choosing(4);
    expect(step(table).durationMs).toBe(35_000);
    expect(card(table).answered).toEqual({ count: 0, total: 3 });
    expect(table.answer(heroOf(table), 0)).toBe('INVALID_ANSWER');
    const [liar] = liarsOf(table);
    expect(table.answer(liar!, card(table, liar).own!)).toBe('INVALID_ANSWER');
    expect(table.answer(liar!, 99)).toBe('INVALID_ANSWER');
  });

  it('points: for the truth, for a lie by the share of the believers, for the hero by the share of those who know them', () => {
    const table = choosing(5);
    const [a, b, c, d] = liarsOf(table) as [string, string, string, string];
    const truth = at(table, TRUTH);
    table.answer(a, truth);
    table.answer(b, truth);
    table.answer(c, truth);
    table.answer(d, card(table, a).own!);
    const { points, outcome } = card(table);
    expect(points).toEqual({ [heroOf(table)]: 750, [a]: 1500, [b]: 1000, [c]: 1000, [d]: 0 });
    expect(outcome).toMatchObject({ truth, matched: [], choices: { [a]: truth, [d]: card(table, a).own } });
    const tallies = table.trip.tallies;
    expect(tallies[a]).toMatchObject({ fooled: 1, truths: 1 });
    expect(tallies[d]).toMatchObject({ fooled: 0, truths: 0 });
  });

  it('a lie that is the truth: they aren’t told, choose like everybody, and have found it; their choice does not count', () => {
    const table = choosing(4, {}, ['Настоящая ПРАВДА!']);
    const hero = heroOf(table);
    const [lucky, b, c] = liarsOf(table) as [string, string, string];
    const truth = at(table, TRUTH);
    expect(card(table).options!.filter((text) => text === TRUTH)).toHaveLength(1);
    // It looks exactly as a lie of one's own does.
    expect(card(table, lucky)).toMatchObject({ own: truth, mine: null, outcome: null, watching: null });
    expect(JSON.stringify(card(table, lucky))).not.toContain('matched');
    expect(table.answer(lucky, truth)).toBe('INVALID_ANSWER');
    expect(card(table).answered).toEqual({ count: 0, total: 3 });
    table.answer(lucky, card(table, b).own!);
    table.answer(b, truth);
    table.answer(c, card(table, b).own!);
    const { points, outcome } = card(table);
    expect(outcome!.matched).toEqual([lucky]);
    expect(outcome!.choices).toEqual({ [b]: truth, [c]: card(table, b).own });
    // b: the truth and one believer of the only one who could; the hero: two of three.
    expect(points).toEqual({ [hero]: 650, [lucky]: 1000, [b]: 2500, [c]: 0 });
    expect(table.trip.tallies[lucky]).toMatchObject({ truths: 1, fooled: 0 });
  });

  it('nobody has chosen the truth, but somebody has written it: no line says that nobody knows it', () => {
    const table = choosing(4, {}, [TRUTH]);
    const [lucky, b, c] = liarsOf(table) as [string, string, string];
    table.answer(lucky, card(table, b).own!);
    table.answer(b, card(table, c).own!);
    table.answer(c, card(table, b).own!);
    expect(card(table).outcome!.counts[at(table, TRUTH)]).toBe(0);
    expect(content.lines.truth_nobody).not.toContain(table.view().game.line);
  });

  it('nobody has found it: the hero gets nothing, and the narrator has a line for that', () => {
    const table = choosing(4);
    const [a, b, c] = liarsOf(table) as [string, string, string];
    table.answer(a, card(table, b).own!);
    table.answer(b, card(table, c).own!);
    table.answer(c, card(table, a).own!);
    expect(card(table).points![heroOf(table)]).toBe(0);
    const lines = content.lines.hero_none_right.map((line) => line.replaceAll('{name}', table.trip.names[heroOf(table)]!));
    expect(lines).toContain(table.view().game.line);
  });
});

describe('no truth, no card', () => {
  const isCancelled = (table: Table) => {
    expect(step(table).kind).toBe('reveal');
    for (const id of table.ids) expect(card(table, id)).toMatchObject({ cancelled: true, points: null, outcome: null, options: null });
  };

  it('the hero has not written: nobody gets anything, and the hero is back in the queue', () => {
    const table = writing();
    const [hero, before, counts] = [heroOf(table), table.trip.scores, table.trip.heroCounts];
    for (const id of liarsOf(table)) table.answer(id, [`ложь ${id}`]);
    table.wait(60_000);
    isCancelled(table);
    expect(table.trip.scores).toEqual(before);
    expect(table.trip.heroCounts).toEqual(counts);
    expect(hero).toBe(heroOf(table));
  });

  it('the hero’s phone is lost for long: nobody waits; with a draft it goes on', () => {
    const lost = writing();
    lost.drop(heroOf(lost));
    lost.wait(15_000);
    isCancelled(lost);

    const typed = writing();
    typed.send(heroOf(typed), { type: 'draft', step: typed.trip.step.id, texts: [TRUTH] });
    typed.drop(heroOf(typed));
    typed.wait(15_000);
    expect(card(typed).options).toContain(TRUTH);
    // They are not needed any more.
    for (const id of liarsOf(typed)) typed.answer(id, at(typed, TRUTH));
    expect(card(typed)).toMatchObject({ cancelled: false, points: { [heroOf(typed)]: 1000 } });
  });

  it.each(['writing', 'choosing'])('the hero leaves while they are %s: their truth is not shown', (when) => {
    const table = when === 'writing' ? writing() : choosing();
    const hero = heroOf(table);
    if (when === 'writing') table.answer(hero, [TRUTH]);
    table.leave(hero);
    isCancelled(table);
    for (const id of table.ids) expect(JSON.stringify(table.view(id))).not.toContain(TRUTH);
    table.next(table.ids[0]);
    expect(table.view().phase).toBe('playing');
  });

  it('a liar leaves: nobody waits for them, their lie stays', () => {
    const table = choosing(4);
    const [a, b, c] = liarsOf(table) as [string, string, string];
    const lie = card(table, a).own!;
    table.leave(a);
    expect(card(table).answered.total).toBe(2);
    table.answer(b, lie);
    table.answer(c, at(table, TRUTH));
    expect(step(table).kind).toBe('reveal');
    expect(card(table).outcome!.counts[lie]).toBe(1);
  });
});

describe('another question', () => {
  it('only the hero may ask, once a trip, in the first ten seconds; everybody begins anew', () => {
    const table = writing();
    const hero = heroOf(table);
    const [liar] = liarsOf(table);
    const { text } = card(table);
    for (const id of liarsOf(table)) expect(card(table, id).swapUntil).toBeNull();
    expect(card(table, hero).swapUntil).toBe(table.now + 10_000);
    expect(table.swap(liar!)).toBe('SWAP_OVER');
    table.answer(liar!, ['поспешная ложь']);
    table.wait(9_000);
    expect(table.swap(hero)).toBe('ok');
    expect(card(table)).toMatchObject({ swapped: true, heroId: hero, answered: { count: 0 } });
    expect(card(table).text).not.toBe(text);
    expect(card(table).text).toContain(table.trip.names[hero]);
    expect(card(table, liar).entry!.texts).toEqual(['']);
    expect(step(table).durationMs).toBe(60_000);
    expect(card(table, hero).swapUntil).toBeNull();
    expect(table.swap(hero)).toBe('SWAP_USED');
  });

  it('not later, and not when they choose already', () => {
    const late = writing();
    late.wait(10_600);
    expect(late.swap(heroOf(late))).toBe('SWAP_OVER');
    const quick = choosing();
    expect(card(quick, heroOf(quick)).swapUntil).toBeNull();
    expect(quick.swap(heroOf(quick))).toBe('SWAP_OVER');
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
