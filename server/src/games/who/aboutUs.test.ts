// The evening of lies about us: the survey, the turns of the heroes, the final; and that nobody sees an
// answer of the survey before its time.
import { describe, expect, it } from 'vitest';
import type { WhoFinalCard, WhoHeroTruthCard, WhoSettings } from '@party/shared';
import type { AboutUsCard, AboutUsData } from './cards/aboutUs.js';
import { dealAboutUs } from './plan.js';
import { content, seeded, Table } from './table.fixture.js';

function evening(players = 4, settings: Partial<WhoSettings> = {}, seed = 1): Table {
  const table = new Table(players, { program: 'aboutUs', ...settings }, seed);
  expect(table.start()).toBe('ok');
  return table;
}
/** Everybody is asked about themselves, nobody has written. */
function survey(players = 4, settings: Partial<WhoSettings> = {}, seed = 1): Table {
  const table = evening(players, settings, seed);
  table.next();
  return table;
}
const card = (table: Table, id: string | null = 'p1') => table.view(id).game.trip!.card as WhoHeroTruthCard;
const data = (table: Table) => table.trip.current!.data as AboutUsData;
const step = (table: Table) => table.view().game.trip!.step;
const heroOf = (table: Table) => data(table).turn!.heroId;
const liarsOf = (table: Table) => table.ids.filter((id) => id !== heroOf(table));
const truthOf = (id: string) => `правда-${id}-конец`;
const everybody = (table: Table) => [...table.ids, null];
const at = (table: Table, text: string) => card(table).options!.indexOf(text);

/** The survey is over: `ids` have written their truth, the others nothing. */
function turns(players = 4, settings: Partial<WhoSettings> = {}, ids?: string[], seed = 1): Table {
  const table = survey(players, settings, seed);
  for (const id of ids ?? table.ids) expect(table.answer(id, [truthOf(id)])).toBe('ok');
  if (ids) table.wait(60_000);
  return table;
}
/** The liars have written: now they choose. */
function choosing(table: Table): Table {
  const { id } = table.trip.step;
  for (const [i, liar] of liarsOf(table).entries()) table.answer(liar, [`выдумка ${'абвгдежзи'[i]!.repeat(6)}`], id);
  expect(card(table).options).not.toBeNull();
  return table;
}
/** Every liar has found the truth. */
function reveal(table: Table): Table {
  choosing(table);
  const truth = at(table, truthOf(heroOf(table)));
  for (const id of liarsOf(table)) table.answer(id, truth);
  expect(step(table).kind).toBe('reveal');
  return table;
}

describe('the evening', () => {
  it.each([3, 4, 5, 6, 7, 8, 9, 10])('%i players: the survey, a turn for each of up to six heroes, the table, the final, the results', (players) => {
    const table = evening(players, {}, players);
    const heroes = Math.min(players, 6);
    const seen: string[] = [];
    while (table.view().phase === 'playing') {
      const { stop, step: now, card: shown } = table.view().game.trip!;
      expect(stop.times).toBe(1);
      const on = shown?.type === 'truthHero' ? (shown.survey ? 'survey' : `hero ${shown.turn!.number}/${shown.turn!.total}`) : shown ? 'final' : 'none';
      seen.push(`${stop.isFinal ? 'F' : stop.number} ${now.kind} ${on}`);
      if (now.kind === 'choice') table.answerAll();
      else expect(table.next()).toBe('ok');
    }
    expect(seen).toEqual([
      '1 intro none',
      '1 choice survey',
      ...Array.from({ length: heroes }, (_, i) => ['choice', 'choice', 'reveal'].map((kind) => `1 ${kind} hero ${i + 1}/${heroes}`)).flat(),
      '1 table none',
      'F intro none',
      'F choice final',
      ...Array.from({ length: players }, () => ['F choice final', 'F reveal final']).flat(),
    ]);
    const { results } = table.view().game;
    expect(results).toMatchObject({ program: 'aboutUs', early: false });
    expect(Object.keys(results!.titles)).toHaveLength(players);
  });

  it('three are needed; 18+ needs everybody’s word', () => {
    expect(new Table(2, { program: 'aboutUs' }).start()).toBe('NOT_ENOUGH_PLAYERS');
    const table = new Table(3, { program: 'aboutUs', level: 2 });
    expect(table.start()).toBe('NOT_ALL_ADULTS');
    for (const id of table.ids) table.send(id, { type: 'confirmAdult' });
    expect(table.start()).toBe('ok');
  });

  it('themes and the length left from a trip change nothing: the final is that of a normal trip', () => {
    const table = evening(3, { length: 'long', themes: [] });
    table.toCard('twoTruths');
    table.answerAll();
    const { turn } = table.view().game.trip!.card as WhoFinalCard;
    const lie = turn!.statements.indexOf(`lie of ${turn!.authorId}`);
    const [a, b] = table.ids.filter((id) => id !== turn!.authorId);
    table.answer(a!, lie);
    table.answer(b!, lie === 0 ? 1 : 0);
    expect((table.view().game.trip!.card as WhoFinalCard).points).toEqual({ [a!]: 1500, [b!]: 0, [turn!.authorId]: 750 });
  });

  it('no line about the trip, one before the final', () => {
    const said = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const table = evening(3, {}, seed);
      table.playUntil(({ position }) => position.stop === 1);
      expect(content.lines.final_start).toContain(table.view().game.line);
      table.finish();
      said.add(table.view().game.line!);
    }
    for (const line of content.silentOn.aboutUs) expect(said).not.toContain(line);
  });
});

describe('the survey', () => {
  it('everybody has a question of their own about themselves, a minute, 40 characters, no jokers', () => {
    const table = survey();
    expect(step(table).durationMs).toBe(60_000);
    expect(new Set(table.ids.map((id) => card(table, id).text)).size).toBe(4);
    for (const id of table.ids) {
      expect(card(table, id)).toMatchObject({ heroId: id, turn: null, survey: { heroes: null }, entry: { texts: [''], ready: false, maxLength: 40 }, options: null, joker: null, answered: { count: 0, total: 4 } });
      expect(card(table, id).text).toContain(table.trip.names[id]);
      expect(card(table, id).text).not.toContain('{hero}');
      expect(card(table, id).hint).not.toBe('');
      expect(table.answer(id, ['x'.repeat(41)])).toBe('INVALID_ANSWER');
      expect(table.answer(id, ['что-то'], undefined, true)).toBe('NO_JOKER');
    }
    expect(card(table, null)).toMatchObject({ text: '', entry: null });
  });

  it('nobody sees the others’ questions or answers', () => {
    const table = survey();
    const texts = Object.fromEntries(table.ids.map((id) => [id, card(table, id).text]));
    table.answer('p2', [truthOf('p2')]);
    table.send('p3', { type: 'draft', step: table.trip.step.id, texts: [truthOf('p3')] });
    for (const id of everybody(table)) {
      const seen = JSON.stringify(table.view(id));
      for (const other of table.ids.filter((one) => one !== id)) {
        expect(seen).not.toContain(truthOf(other));
        expect(seen).not.toContain(JSON.stringify(texts[other]).slice(1, -1));
      }
    }
    expect(card(table, 'p2').entry).toMatchObject({ texts: [truthOf('p2')], ready: true });
  });

  it('level: the questions are not above it, each is new for the room while there are new ones', () => {
    const levels = new Map(content.stops.flatMap(({ cards }) => cards).map(({ id, level }) => [id, level]));
    for (const level of [0, 1, 2] as const) {
      for (let seed = 1; seed <= 20; seed++) {
        const players = Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
        const deal = (seen: readonly string[]) => Object.values(dealAboutUs(content, 'us.1', level, { except: new Set(), seen }, players, seeded(seed)).questions).map(({ id }) => id);
        const first = deal([]);
        expect(new Set(first).size).toBe(10);
        for (const id of first) expect(levels.get(id)).toBeLessThanOrEqual(level);
        if (level > 0) expect(deal(first).filter((id) => first.includes(id))).toEqual([]);
      }
    }
  });

  it('the room remembers the questions: the next evening has others', () => {
    const table = evening(3);
    const ids = () => Object.values((table.trip.current!.card as AboutUsCard).questions).map(({ id }) => id);
    table.next();
    const first = ids();
    table.finish();
    table.start();
    table.next();
    expect(ids().filter((id) => first.includes(id))).toEqual([]);
  });
});

describe('another question', () => {
  it('changes only for whoever has asked, once, in the first ten seconds; the time goes on', () => {
    const table = survey();
    const before = Object.fromEntries(table.ids.map((id) => [id, card(table, id).text]));
    const { id: stepId, endsAt } = step(table);
    table.answer('p1', [truthOf('p1')]);
    table.answer('p2', [truthOf('p2')]);
    table.wait(9_000);
    expect(card(table, 'p2').swapUntil).toBe(table.now + 1_000);
    expect(table.swap('p2')).toBe('ok');
    expect(step(table)).toMatchObject({ id: stepId, endsAt });
    expect(card(table, 'p2')).toMatchObject({ entry: { texts: [''], ready: false }, swapUntil: null, answered: { count: 1 } });
    expect(card(table, 'p2').text).toContain('P2');
    expect(Object.values(before)).not.toContain(card(table, 'p2').text);
    for (const id of ['p1', 'p3', 'p4']) expect(card(table, id).text).toBe(before[id]);
    expect(card(table, 'p1').entry).toMatchObject({ texts: [truthOf('p1')], ready: true });
    // Nobody is told.
    for (const id of table.ids) expect(card(table, id).swapped).toBe(false);
    expect(table.swap('p2')).toBe('SWAP_USED');
    expect(table.swap('p3')).toBe('ok');
    expect(new Set(table.ids.map((id) => card(table, id).text)).size).toBe(4);
  });

  it('the new question is the one that is played, and the room remembers both', () => {
    const table = survey(3);
    const old = data(table).questions.p2!.id;
    table.swap('p2');
    const { id, text } = data(table).questions.p2!;
    expect(table.room.game.memory.seenCards).toEqual(expect.arrayContaining([old, id]));
    for (const player of table.ids) table.answer(player, [truthOf(player)]);
    table.playUntil(() => heroOf(table) === 'p2');
    expect(card(table).text).toBe(text);
  });

  it('not later, and not when the heroes come', () => {
    const late = survey();
    late.wait(10_600);
    expect(late.swap('p1')).toBe('SWAP_OVER');
    const quick = turns();
    for (const id of quick.ids) {
      expect(card(quick, id).swapUntil).toBeNull();
      expect(quick.swap(id)).toBe('SWAP_OVER');
    }
  });

  it('on the mildest level there are too few questions for ten to change: the last is told so and keeps theirs', () => {
    const table = survey(10, { level: 0 });
    const answers = table.ids.map((id) => table.swap(id));
    expect(answers).toEqual([...Array.from({ length: 9 }, () => 'ok'), 'NO_OTHER_CARD']);
    expect(new Set(table.ids.map((id) => card(table, id).text)).size).toBe(10);
  });
});

describe('the turn of a hero', () => {
  it('the others lie, a minute; the hero has nothing to write and nobody waits for them', () => {
    const table = turns();
    const hero = heroOf(table);
    expect(step(table).durationMs).toBe(60_000);
    for (const id of table.ids) {
      expect(card(table, id)).toMatchObject({ heroId: hero, turn: { number: 1, total: 4 }, survey: null, options: null, watching: null, outcome: null, answered: { count: 0, total: 3 } });
      expect(card(table, id).text).toBe(data(table).questions[hero]!.text);
      expect(card(table, id).entry === null).toBe(id === hero);
    }
    expect(table.answer(hero, ['ещё одна правда'])).toBe('INVALID_ANSWER');
    expect(table.send(hero, { type: 'draft', step: table.trip.step.id, texts: ['ещё'] })).toBe('INVALID_ANSWER');
  });

  it('then they look for the truth, and only the hero watches', () => {
    const table = choosing(turns());
    const hero = heroOf(table);
    const [first] = liarsOf(table);
    const truth = at(table, truthOf(hero));
    expect(step(table).durationMs).toBe(35_000);
    expect(card(table).options).toHaveLength(5);
    table.answer(first!, truth);
    for (const id of [...liarsOf(table), null]) {
      expect(card(table, id)).toMatchObject({ watching: null, outcome: null, points: null });
      expect(JSON.stringify(table.view(id))).not.toMatch(/isTrue|matched":\[|authors/);
    }
    expect(card(table, hero)).toMatchObject({ own: truth, watching: { choices: { [first!]: truth } } });
    expect(table.answer(hero, 0)).toBe('INVALID_ANSWER');
  });

  it('up to six players: points as on a trip, for the hero too', () => {
    const table = reveal(turns());
    expect(card(table).points).toEqual(Object.fromEntries(table.ids.map((id) => [id, 1000])));
    expect(table.trip.tallies[heroOf(table)]).toMatchObject({ guesses: 3, guessed: 3 });
  });

  it('anonymous votes: the hero sees how many, not who; everybody only their own points', () => {
    const table = choosing(turns(4, { anonymous: true }));
    const [first] = liarsOf(table);
    table.answer(first!, at(table, truthOf(heroOf(table))));
    expect(card(table, heroOf(table)).watching!.choices).toBeNull();
    for (const id of liarsOf(table)) table.answer(id, at(table, truthOf(heroOf(table))));
    for (const id of table.ids) {
      expect(card(table, id).outcome!.choices).toBeNull();
      expect(Object.keys(card(table, id).points!)).toEqual([id]);
    }
  });

  it('no answer of the survey is on any phone before its hero’s options', () => {
    const table = turns(5);
    const shown = new Set<string>();
    while (table.trip.position.stop === 0 && step(table).kind !== 'table') {
      if (step(table).kind === 'choice') {
        if (card(table).options) shown.add(heroOf(table));
        for (const viewer of everybody(table)) {
          const seen = JSON.stringify(table.view(viewer));
          for (const id of table.ids) if (!shown.has(id)) expect(seen).not.toContain(truthOf(id));
        }
        table.answerAll();
      } else table.next();
    }
    expect(shown.size).toBe(5);
  });
});

describe('seven players or more', () => {
  it('everybody is told at once that six truths are played; the rest are never seen; the hero gets no points', () => {
    const table = survey(9);
    for (const id of table.ids) expect(card(table, id).survey).toEqual({ heroes: 6 });
    for (const id of table.ids) table.answer(id, [truthOf(id)]);
    const heroes = data(table).turns.map(({ heroId }) => heroId);
    expect(new Set(heroes).size).toBe(6);
    const others = table.ids.filter((id) => !heroes.includes(id));
    while (step(table).kind !== 'table') {
      for (const viewer of everybody(table)) {
        for (const id of others) expect(JSON.stringify(table.view(viewer))).not.toContain(truthOf(id));
      }
      if (step(table).kind === 'reveal') {
        table.next();
        continue;
      }
      reveal(table);
      expect(card(table).points![heroOf(table)]).toBe(0);
      expect(card(table).points![liarsOf(table)[0]!]).toBe(1000);
    }
    expect(JSON.stringify(table.trip)).not.toContain(truthOf(others[0]!));
  });

  it('six of those who have written are chosen, by chance', () => {
    const written = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'];
    const chosen = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const heroes = data(turns(10, {}, written, seed)).turns.map(({ heroId }) => heroId);
      expect(heroes).toHaveLength(6);
      for (const id of heroes) {
        expect(written).toContain(id);
        chosen.add(id);
      }
    }
    expect(chosen.size).toBe(7);
  });

  it('one of the six leaves: nobody takes their place', () => {
    const table = turns(8);
    const last = data(table).turns.at(-1)!.heroId;
    table.leave(last);
    let played = 0;
    while (step(table).kind !== 'table') {
      if (step(table).kind === 'reveal') {
        played++;
        table.next(table.ids[0]);
      } else table.answerAll();
    }
    expect(played).toBe(5);
  });
});

describe('no truth, no turn', () => {
  it('whoever has not written has no turn; a draft counts', () => {
    const table = survey();
    table.answer('p1', [truthOf('p1')]);
    table.send('p3', { type: 'draft', step: table.trip.step.id, texts: [truthOf('p3')] });
    table.wait(60_000);
    expect(data(table).turns.map(({ heroId }) => heroId).sort()).toEqual(['p1', 'p3']);
    expect(card(table).turn).toEqual({ number: 1, total: 2 });
  });

  it('nobody has written: a word about it, then the table and the final', () => {
    const table = turns(4, {}, []);
    expect(step(table).kind).toBe('reveal');
    for (const id of table.ids) expect(card(table, id)).toMatchObject({ text: '', turn: null, survey: null, options: null, outcome: null, points: {} });
    table.next();
    expect(step(table).kind).toBe('table');
    table.toCard('twoTruths');
    table.finish();
    expect(table.view().game.results).toMatchObject({ early: false });
  });

  it.each(['write', 'choose'])('the hero leaves while the others %s: on to the next one, and that truth is not shown', (when) => {
    const table = turns(5);
    if (when === 'choose') choosing(table);
    const hero = heroOf(table);
    const next = data(table).turns[1]!.heroId;
    table.leave(hero);
    expect(heroOf(table)).toBe(next);
    expect(step(table).kind).toBe('choice');
    expect(card(table)).toMatchObject({ heroId: next, turn: { number: 2, total: 5 }, options: null, answered: { count: 0, total: 3 } });
    for (const id of everybody(table)) expect(JSON.stringify(table.view(id))).not.toContain(truthOf(hero));
    expect(table.trip.scores).toEqual({});
  });

  it('the hero leaves when all is shown: it stays on the screens', () => {
    const table = reveal(turns(5));
    const hero = heroOf(table);
    table.leave(hero);
    expect(card(table, table.ids[0])).toMatchObject({ heroId: hero, outcome: { truth: at(table, truthOf(hero)) } });
    table.next(table.ids[0]);
    expect(card(table).turn!.number).toBe(2);
  });

  it('a liar leaves when all is shown: what they have chosen stays on the screens', () => {
    const table = reveal(turns(5));
    const { outcome } = card(table);
    const [liar] = liarsOf(table);
    table.leave(liar!);
    expect(card(table, table.ids[0]).outcome).toEqual(outcome);
    table.next(table.ids[0]);
    expect(card(table).answered.total).toBe(3);
  });

  it('the hero’s phone is lost: the turn goes on without waiting for it', () => {
    const table = turns();
    table.drop(heroOf(table));
    reveal(table);
    expect(card(table).points![heroOf(table)]).toBe(1000);
  });

  it('a liar leaves: nobody waits for them, their lie stays', () => {
    const table = choosing(turns(5));
    const [a, ...others] = liarsOf(table);
    const lie = card(table, a).own!;
    table.leave(a!);
    expect(card(table).answered.total).toBe(3);
    for (const id of others) table.answer(id, lie);
    expect(card(table).outcome!.counts[lie]).toBe(3);
  });

  it('a player leaves the survey: nobody waits for them, their answer is not played', () => {
    const table = survey(4);
    table.answer('p4', [truthOf('p4')]);
    table.leave('p4');
    for (const id of table.ids) table.answer(id, [truthOf(id)]);
    expect(data(table).turns.map(({ heroId }) => heroId).sort()).toEqual(['p1', 'p2', 'p3']);
  });
});
