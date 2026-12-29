// The evening of lies: strange facts only, somebody chooses the topic of each, two players are enough.
import { describe, expect, it } from 'vitest';
import type { WhoSettings, WhoTruthCard } from '@party/shared';
import type { FactCard, TruthData } from './cards/truthWorld.js';
import { dealTopics } from './plan.js';
import { content, seeded, Table } from './table.fixture.js';

function evening(players = 4, settings: Partial<WhoSettings> = {}, seed = 1): Table {
  const table = new Table(players, { program: 'lies', ...settings }, seed);
  expect(table.start()).toBe('ok');
  return table;
}
const card = (table: Table, id: string | null = 'p1') => table.view(id).game.trip!.card as WhoTruthCard;
const data = (table: Table) => table.trip.current!.data as TruthData;
const dealt = (table: Table) => (table.trip.current!.card as FactCard).facts;
const chooserOf = (table: Table) => card(table).topic!.chooserId;
const isTopic = (table: Table) => table.trip.step.kind === 'choice' && data(table).fact === null;
const toTopic = (table: Table, round = 1) =>
  table.playUntil(({ position, step, current }) => position.stop >= round - 1 && step.kind === 'choice' && (current!.data as TruthData).fact === null);
/** For the truth, before the round multiplies it. */
const FOR_TRUTH = 1000;
const tableIsOn = (table: Table) => table.view().phase === 'playing';
const everybody = (table: Table) => [...table.ids, null];

describe('the evening of lies', () => {
  it.each([2, 3, 4, 5, 6, 7, 8, 9, 10])('%i players: three facts, three more and the final, then the results', (players) => {
    const table = evening(players, {}, players);
    const seen: string[] = [];
    while (table.view().phase === 'playing') {
      const { stop, step, card } = table.view().game.trip!;
      const what = card?.type === 'truthWorld' && step.kind === 'choice' ? (card.topic ? 'topic' : card.entry ? 'lies' : 'truth') : step.kind;
      seen.push(`${stop.number}×${stop.times} ${what}${card ? ` ${card.number}/${card.total}` : ''}`);
      if (step.kind === 'choice') table.answerAll();
      else expect(table.next()).toBe('ok');
    }
    const round = (n: number, facts: number) => [
      `${n}×${n} intro`,
      ...Array.from({ length: facts }, (_, i) => ['topic', 'lies', 'truth', 'reveal'].map((what) => `${n}×${n} ${what} ${i + 1}/${facts}`)).flat(),
      `${n}×${n} table`,
    ];
    expect(seen).toEqual([...round(1, 3), ...round(2, 3), ...round(3, 1)]);
    expect(table.view().game.results).toMatchObject({ program: 'lies', early: false });
    expect(Object.keys(table.view().game.results!.titles)).toHaveLength(players);
  });

  it('the points count once, twice, three times', () => {
    const table = evening(2);
    for (const times of [1, 2, 3]) {
      toTopic(table, times);
      table.answerAll();
      table.answerAll();
      const truth = data(table).options.findIndex(({ isTrue }) => isTrue);
      table.answer('p1', truth);
      const wrong = data(table).options.findIndex(({ isTrue, authors }) => !isTrue && authors.length === 0);
      table.answer('p2', wrong);
      expect(table.trip.step.kind).toBe('reveal');
      const { p1, p2 } = card(table).points!;
      expect([p1! / times, p2]).toEqual([FOR_TRUTH, 0]);
      table.next();
    }
  });
});

describe('the topic', () => {
  it('one player has ten seconds and four topics, the others see who chooses and from what', () => {
    const table = evening();
    toTopic(table);
    const chooser = chooserOf(table);
    const other = table.ids.find((id) => id !== chooser)!;
    expect(table.view().game.trip!.step.durationMs).toBe(10_000);
    const { topic } = card(table, other);
    expect(new Set(topic!.options).size).toBe(4);
    for (const option of topic!.options) expect(Object.values(content.topics)).toContain(option);
    expect(card(table, other)).toMatchObject({ text: '', hint: '', entry: null, options: null, outcome: null });
    expect(table.answer(other, 1)).toBe('INVALID_ANSWER');
    for (const bad of [4, -1, 0.5, '1', ['x']]) expect(table.answer(chooser, bad as number)).toBe('INVALID_ANSWER');
    expect(table.answer(chooser, 2)).toBe('ok');
    expect(data(table).fact).toBe(dealt(table)[2]);
    expect(card(table, other)).toMatchObject({ topic: null, text: dealt(table)[2]!.text, entry: { ready: false } });
  });

  it('too late, gone or without a phone: the game chooses', () => {
    const late = evening();
    toTopic(late);
    late.wait(9_999);
    expect(isTopic(late)).toBe(true);
    late.wait(1);
    expect(data(late).fact).toBe(dealt(late)[0]);

    const gone = evening();
    toTopic(gone);
    const chooser = chooserOf(gone);
    gone.leave(chooser);
    expect(data(gone).fact).toBe(dealt(gone)[0]);
    expect(data(gone).players).not.toContain(chooser);
    gone.answerAll();
    expect(data(gone).writing).toBeNull();

    const offline = evening();
    toTopic(offline);
    offline.drop(chooserOf(offline));
    offline.wait(10_000);
    expect(data(offline).fact).toBe(dealt(offline)[0]);
  });

  it('everybody has a turn, never twice in a row', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const table = evening(3, {}, seed);
      const choosers: string[] = [];
      for (let i = 0; i < 6; i++) {
        table.playUntil(() => isTopic(table));
        choosers.push(chooserOf(table));
        table.answerAll();
      }
      expect(new Set(choosers.slice(0, 3)).size).toBe(3);
      for (const id of table.ids) expect(choosers.filter((chooser) => chooser === id)).toHaveLength(2);
      expect(choosers.some((id, i) => id === choosers[i + 1])).toBe(false);
    }
  });

  it('in the final the last place chooses, of those who are here', () => {
    const chosen = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      const table = evening(4, {}, seed);
      table.playUntil(({ position, step }) => position.stop === 2 && step.kind === 'intro');
      const { scores } = table.trip;
      const fewest = Math.min(...table.ids.map((id) => scores[id] ?? 0));
      const last = table.ids.filter((id) => (scores[id] ?? 0) === fewest);
      if (seed % 2 === 0 && last.length === 1) {
        table.drop(last[0]!);
        table.wait(60_000); // by now anybody may turn the page
        expect(table.next(table.room.players.find((p) => p.offlineSince === null)!.id)).toBe('ok');
        expect(chooserOf(table)).not.toBe(last[0]);
      } else {
        table.next();
        expect(last).toContain(chooserOf(table));
      }
      chosen.add(chooserOf(table));
    }
    expect(chosen.size).toBeGreaterThan(1);
  });
});

describe('the facts', () => {
  it('no fact twice an evening; only those that were shown are remembered', () => {
    const table = evening(3);
    const shown: string[] = [];
    while (tableIsOn(table)) {
      table.playUntil(() => isTopic(table));
      if (!tableIsOn(table)) break;
      expect(table.room.game.memory.seenCards).toEqual(shown);
      expect(dealt(table)).toHaveLength(4);
      for (const { id } of dealt(table)) expect(shown).not.toContain(id);
      table.answerAll();
      shown.push(data(table).fact!.id);
    }
    expect(shown).toHaveLength(7);
    expect(new Set(shown).size).toBe(7);
  });

  it('new for the room first; when everything was shown, the oldest', () => {
    const ids = content.facts.map(({ id }) => id);
    const of = (topic: string) => content.facts.filter((fact) => fact.topic === topic).map(({ id }) => id);
    const topics = Object.keys(content.topics);
    // Two topics have something new: they are always among the four.
    const fresh = [of(topics[0]!)[0]!, of(topics[1]!)[1]!];
    for (let seed = 1; seed <= 20; seed++) {
      const { facts } = dealTopics(content, 'x', { except: new Set(), seen: ids.filter((id) => !fresh.includes(id)) }, 4, seeded(seed));
      expect(facts).toHaveLength(4);
      expect(facts.map(({ id }) => id)).toEqual(expect.arrayContaining(fresh));
      const old = dealTopics(content, 'x', { except: new Set([ids[0]!]), seen: ids }, 4, seeded(seed)).facts;
      expect(old).toHaveLength(4);
      for (const { id } of old) expect(id).not.toBe(ids[0]);
    }
  });

  it('a phone has no fact before the topic is chosen, no truth and no link before the reveal', () => {
    const table = evening();
    toTopic(table);
    const facts = dealt(table);
    const secrets = (list: typeof facts) => list.flatMap(({ id, text, source }) => [JSON.stringify(id), text, source]);
    for (const id of everybody(table)) {
      const sent = JSON.stringify(table.view(id));
      for (const secret of [...secrets(facts), '"truth"', 'https://']) expect(sent).not.toContain(secret);
    }
    table.answerAll();
    const { source } = data(table).fact!;
    const check = () => {
      for (const id of everybody(table)) {
        const sent = JSON.stringify(table.view(id));
        for (const secret of [...secrets(facts.slice(1)), source, 'https://']) expect(sent).not.toContain(secret);
      }
    };
    check();
    table.answerAll();
    check();
    table.answerAll();
    expect(card(table).outcome!.source).toBe(source);
  });
});

describe('two players', () => {
  it('are enough for this evening only', () => {
    const table = new Table(2);
    for (const program of ['trip', 'jokes'] as const) {
      table.change({ program });
      expect(table.start()).toBe('NOT_ENOUGH_PLAYERS');
    }
    table.change({ program: 'lies' });
    expect(table.start()).toBe('ok');
    expect(new Table(1, { program: 'lies' }).start()).toBe('NOT_ENOUGH_PLAYERS');
  });

  it('one is lost: the evening waits, goes on when they are back, and ends when they are not', () => {
    const table = evening(2);
    toTopic(table);
    expect(table.view().game.trip!.endsWithoutPlayersAt).toBeNull();
    table.drop('p2');
    expect(table.view().game.trip!.endsWithoutPlayersAt).not.toBeNull();
    table.comeBack('p2');
    expect(table.view().game.trip!.endsWithoutPlayersAt).toBeNull();
    table.drop('p2');
    table.wait(10 * 60_000);
    expect(table.view().game.results).toMatchObject({ program: 'lies', early: true });
  });

  it('three on this evening may become two; two may not become one', () => {
    const table = evening(3);
    toTopic(table);
    table.leave('p3');
    expect(table.view().phase).toBe('playing');
    table.leave('p2');
    expect(table.view().game.results).toMatchObject({ early: true });
  });
});

describe('what suits the evening', () => {
  it('18+ needs nobody’s word: the facts are for any table', () => {
    const table = new Table(3, { program: 'lies', level: 2 });
    expect(table.view().game.adults).toBeNull();
    expect(table.start()).toBe('ok');
    const jokes = new Table(3, { program: 'jokes', level: 2 });
    expect(jokes.start()).toBe('NOT_ALL_ADULTS');
  });

  it('no line about the trip, one about lies before the final', () => {
    const said = new Set<string>();
    for (let seed = 1; seed <= 25; seed++) {
      const table = evening(2 + (seed % 4), {}, seed);
      table.playUntil(({ position, step }) => position.stop === 2 && step.kind === 'intro');
      expect(content.lines.final_start).toContain(table.view().game.line);
      said.add(table.view().game.line!);
      table.finish();
      said.add(table.view().game.line ?? '');
    }
    for (const line of content.silentOn.lies) expect(said).not.toContain(line);
    expect(said).toContain(content.silentOn.jokes[0]);
  });
});
