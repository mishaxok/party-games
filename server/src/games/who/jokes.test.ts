// The evening of jokes: another plan of the same battles.
import { describe, expect, it } from 'vitest';
import type { WhoQuipCard, WhoSettings } from '@party/shared';
import { inCircle } from './battles.js';
import type { QuipCard, QuipData } from './cards/quip.js';
import { content, seeded, Table } from './table.fixture.js';

function evening(players = 4, settings: Partial<WhoSettings> = {}, seed = 1): Table {
  const table = new Table(players, { program: 'jokes', ...settings }, seed);
  expect(table.start()).toBe('ok');
  return table;
}
const card = (table: Table, id: string | null = 'p1') => table.view(id).game.trip!.card as WhoQuipCard;
const data = (table: Table) => table.trip.current!.data as QuipData;
const toRound = (table: Table, round: number) => table.playUntil(({ position, step }) => position.stop === round - 1 && step.kind === 'choice');

describe('the circle of a round', () => {
  it.each([4, 5, 6, 7, 8, 9, 10])('%i players: as many battles, everybody in two, each time against somebody else', (players) => {
    const ids = Array.from({ length: players }, (_, i) => `p${i}`);
    for (let seed = 1; seed <= 20; seed++) {
      const pairs = inCircle(ids, seeded(seed));
      expect(pairs).toHaveLength(players);
      for (const id of ids) {
        const rivals = pairs.filter((pair) => pair.includes(id)).map((pair) => pair.find((other) => other !== id));
        expect(rivals).toHaveLength(2);
        expect(new Set(rivals).size).toBe(2);
      }
    }
  });
  it('three players are all in both battles', () => {
    expect(inCircle(['a', 'b', 'c'], seeded()).map((group) => group.sort())).toEqual([['a', 'b', 'c'], ['a', 'b', 'c']]);
  });
});

describe('the evening of jokes', () => {
  it('two rounds and the final, each with its intro and its table; then the results', () => {
    const table = evening(5);
    const seen: string[] = [];
    while (table.view().phase === 'playing') {
      const { stop, step, card } = table.view().game.trip!;
      const battle = card?.type === 'quip' ? card.battle : null;
      seen.push(`${stop.number}×${stop.times} ${step.kind}${battle ? ` ${battle.number}/${battle.total}` : ''}`);
      if (step.kind === 'choice') table.answerAll();
      else expect(table.next()).toBe('ok');
    }
    const round = (n: number, battles: number) => [
      `${n}×${n} intro`,
      `${n}×${n} choice`,
      ...Array.from({ length: battles }, (_, i) => ['choice', 'reveal'].map((kind) => `${n}×${n} ${kind} ${i + 1}/${battles}`)).flat(),
      `${n}×${n} table`,
    ];
    expect(seen).toEqual([...round(1, 5), ...round(2, 5), ...round(3, 2)]);
    expect(table.view().game.results).toMatchObject({ program: 'jokes', early: false });
    expect(Object.keys(table.view().game.results!.titles)).toHaveLength(5);
  });

  it('two tasks for everybody, then one of three answers, with their own time', () => {
    const table = evening();
    expect(table.view().game.trip).toMatchObject({ program: 'jokes', intro: null, stop: { title: null } });
    table.next();
    for (const id of table.ids) {
      const { text, ownTasks, entry } = card(table, id);
      expect(text).toBe('');
      expect(new Set(ownTasks).size).toBe(2);
      expect(entry!.texts).toEqual(['', '']);
    }
    expect(table.view().game.trip!.step.durationMs).toBe(80_000);
    table.answerAll();
    expect(table.view().game.trip!.step.durationMs).toBe(20_000);
    toRound(table, 3);
    expect(card(table)).toMatchObject({ ownTasks: null, entry: { texts: ['', '', ''] } });
    expect(content.triples.map(({ text }) => text)).toContain(card(table).text);
    expect(table.view().game.trip!.step.durationMs).toBe(100_000);
    table.answerAll();
    expect(table.view().game.trip!.step.durationMs).toBe(30_000);
  });

  it('each joke comes to the battle it was written for', () => {
    const table = evening(6);
    table.next();
    // A joke is shorter than most tasks: the beginning of the task is enough to know it.
    const start = (task: string) => task.slice(0, 40).trim();
    for (const id of table.ids) expect(table.answer(id, card(table, id).ownTasks!.map((task) => `${id}: ${start(task)}`))).toBe('ok');
    const { battles } = data(table);
    expect(battles).toHaveLength(6);
    for (const { text, jokes } of battles) for (const joke of jokes) expect(joke.text).toBe(`${joke.authorId}: ${start(text)}`);
  });

  it('one of the two is not written: only its battle is without it; three answers may be less', () => {
    const table = evening();
    table.next();
    table.send('p1', { type: 'draft', step: table.trip.step.id, texts: ['', 'вторая'] });
    for (const id of ['p2', 'p3', 'p4']) table.answer(id, [`${id} a`, `${id} b`]);
    table.wait(80_000);
    const mine = data(table).battles.flatMap(({ jokes }) => jokes.filter(({ authorId }) => authorId === 'p1').map(({ text }) => text));
    expect(mine).toEqual(['вторая']);
    toRound(table, 3);
    table.send('p1', { type: 'draft', step: table.trip.step.id, texts: ['раз', '', 'три'] });
    for (const id of ['p2', 'p3', 'p4']) table.answer(id, [id, id, id]);
    table.wait(100_000);
    expect(data(table).battles.flatMap(({ jokes }) => jokes.map(({ text }) => text)).sort()).toEqual(['p2\np2\np2', 'p3\np3\np3', 'p4\np4\np4', 'раз\nтри']);
  });

  it('the points count once, twice, three times; there are no jokers', () => {
    for (const round of [1, 2, 3]) {
      const table = evening(4);
      toRound(table, round);
      expect(card(table).joker).toBeNull();
      table.answerAll();
      table.answerAll(); // both voters choose the same
      expect(Math.max(...Object.values(card(table).points!))).toBe(1500 * round);
    }
    const table = evening(4);
    table.finish();
    expect(Object.values(table.view().game.results!.titles)).not.toContain('thrifty');
  });

  it('tasks of all the themes, whatever the trip has chosen; the level counts', () => {
    const table = evening(10, { level: 0, themes: [] });
    const levels = new Map([...content.triples, ...content.stops.flatMap((stop) => stop.cards)].map(({ id, level }) => [id, level]));
    const shown: string[] = [];
    for (const round of [1, 2, 3]) {
      toRound(table, round);
      shown.push(...(table.trip.current!.card as QuipCard).ids);
    }
    expect(shown).toHaveLength(25);
    expect(new Set(shown).size).toBe(25);
    for (const id of shown) expect(levels.get(id)).toBe(0);
    // The next evening begins with what is new.
    table.finish();
    expect(table.room.game.memory.seenStops).toEqual([]);
    table.start();
    table.next();
    expect((table.trip.current!.card as QuipCard).ids.filter((id) => !shown.includes(id)).length).toBeGreaterThan(5);
  });

  it('no line about the trip or about lies, and one before the final', () => {
    const said = new Set<string>();
    for (let seed = 1; seed <= 25; seed++) {
      const table = evening(3 + (seed % 4), {}, seed);
      table.playUntil(({ position, step }) => position.stop === 2 && step.kind === 'intro');
      expect(content.lines.final_start).toContain(table.view().game.line);
      said.add(table.view().game.line!);
      table.finish();
      said.add(table.view().game.line ?? '');
    }
    for (const line of content.silentOn.jokes) expect(said).not.toContain(line);
    expect(JSON.stringify(content.lines)).toContain(content.silentOn.jokes[0]);
  });

  it('somebody leaves between the rounds: the next one is dealt to those who are here', () => {
    const table = evening(5);
    table.playUntil(({ step }) => step.kind === 'table');
    table.leave('p5');
    toRound(table, 2);
    expect(data(table).tasks).toHaveLength(4);
    expect(data(table).tasks.flatMap(({ authors }) => authors)).not.toContain('p5');
    table.finish();
    expect(table.view().game.results!.table).toHaveLength(4);
  });
});

describe('a trip without jokes', () => {
  it('has only the other cards', () => {
    const table = new Table(4, { length: 'long', jokes: false, whose: false, heroTruth: false, final: false });
    table.start();
    expect(table.trip.plan.flatMap((stop) => stop.cards.map(({ type }) => type))).not.toContain('quip');
    table.finish();
    expect(table.view().game.results).toMatchObject({ program: 'trip', stops: 6, cards: 30 });
  });
  it('the settings refuse anything else', () => {
    const table = new Table();
    for (const bad of [{ program: 'party' }, { program: null }, { jokes: 1 }, { jokes: null }]) expect(table.change(bad)).toBe('INVALID_SETTINGS');
    expect(table.change({ program: 'jokes', jokes: false })).toBe('ok');
  });
});

describe('titles for the length of the jokes', () => {
  it('the shortest and the longest', () => {
    const table = evening(4);
    table.next();
    const words = { p1: 'я', p2: 'обычная шутка', p3: 'обычная шутка', p4: 'очень длинная шутка с прологом и эпилогом' } as Record<string, string>;
    for (const id of table.ids) table.answer(id, [`${words[id]} ${id}`, `${words[id]} ${id}!`]);
    table.playUntil(({ step }) => step.kind === 'table');
    const { p1, p2, p4 } = table.trip.tallies;
    const length = (tally: typeof p1) => tally!.letters / tally!.texts;
    expect(p1!.texts).toBe(2);
    expect(length(p1)).toBeLessThan(length(p2));
    expect(length(p4)).toBeGreaterThan(length(p2));
    // Three answers of the final are three texts, not a long one.
    toRound(table, 3);
    const before = table.trip.tallies.p1!;
    for (const id of table.ids) table.answer(id, ['раз', 'два', 'три']);
    table.playUntil(({ step }) => step.kind === 'table');
    const after = table.trip.tallies.p1!;
    expect([after.texts - before.texts, after.letters - before.letters]).toEqual([3, 9]);
  });
});
