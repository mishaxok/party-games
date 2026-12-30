import { describe, expect, it } from 'vitest';
import { countWords, type WhoRemixCard, type WhoSettings } from '@party/shared';
import type { RemixData } from './cards/remix.js';
import { DEALT_WORDS } from './content.js';
import { dealRemix } from './plan.js';
import { content, PLAIN, seeded, Table } from './table.fixture.js';
import { build, builtTexts, dealWords, MAX_PICKED, newBuilding, wordsOf } from './words.js';

const { common, spare } = content.remix;

describe('the words', () => {
  it('are cut out without marks, in small letters, and without the common ones', () => {
    expect(wordsOf('Кофе, «тишина»… и НЕ звонит что-то!', common)).toEqual(['кофе', 'тишина', 'звонит', 'что-то']);
    expect(wordsOf(`${'а'.repeat(60)} кот — !!!`, common)).toEqual(['кот']);
    expect([countWords('раз, два — три'), countWords('  '), countWords('!!! ...')]).toEqual([3, 0, 0]);
  });

  it('come to everybody evenly, never their own, never twice', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const written = { a: 'кот ест рыбу утром тихо', b: 'Кот спит днём очень громко', c: 'дождь поёт песню старому зонту', d: '' };
      const ids = Object.keys(written);
      const dealt = dealWords(written, ids, { common, spare }, seeded(seed));
      const all = ids.flatMap((id) => wordsOf(written[id as keyof typeof written], common));
      for (const id of ids) {
        const hand = dealt[id]!;
        expect(hand).toHaveLength(DEALT_WORDS);
        expect(new Set(hand).size).toBe(DEALT_WORDS);
        const own = wordsOf(written[id as keyof typeof written], common);
        expect(hand.filter((word) => own.includes(word))).toEqual([]);
        expect(hand.filter((word) => all.includes(word)).length).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('nobody has written anything: the spare ones; a lot: no more than a hand', () => {
    const none = dealWords({}, ['a', 'b'], { common, spare }, seeded());
    expect(none.a!.every((word) => spare.includes(word))).toBe(true);
    const lots = Array.from({ length: 40 }, (_, i) => `слово${i}`).join(' ');
    expect(dealWords({ a: lots }, ['a', 'b'], { common, spare }, seeded()).b).toHaveLength(DEALT_WORDS);
  });

  it('are taken by their numbers: a dealt one once, a common one again and again, nothing else', () => {
    const building = newBuilding({ a: ['кот', 'спит'] }, ['и', 'не']);
    for (const bad of [[0, 0], [4], [-1], [0.5], ['0'], [NaN], 'кот', null, {}, Array(MAX_PICKED + 1).fill(2)]) {
      expect(build(building, 'a', bad, true)).toBeNull();
    }
    expect(build(building, 'a', [], true)).toBeNull();
    expect(build(building, 'b', [0], true)).toBeNull();
    expect(build(building, '__proto__', [0], true)).toBeNull();
    const sent = build(building, 'a', [1, 2, 3, 2, 0], true)!;
    expect(builtTexts(sent)).toEqual({ a: 'Спит и не и кот' });
    expect(builtTexts(build(sent, 'a', [0], false)!)).toEqual({ a: 'Кот' });
    expect(builtTexts(build(sent, 'a', [], false)!)).toEqual({ a: 'Спит и не и кот' }); // erased: what was sent stays
    expect(builtTexts(building)).toEqual({ a: '' });
  });
});

function warmup(players = 4, settings: Partial<WhoSettings> = {}, seed = 1): Table {
  const table = new Table(players, { ...PLAIN, remix: true, length: 'long', final: false, ...settings }, seed);
  expect(table.start()).toBe('ok');
  table.toCard('remix');
  return table;
}
const card = (table: Table, id: string | null = 'p1') => table.view(id).game.trip!.card as WhoRemixCard;
const data = (table: Table) => table.trip.current!.data as RemixData;

describe('the card', () => {
  it('a warm-up, the words, the battles', () => {
    const table = warmup(5);
    expect(table.view().game.trip!.step.durationMs).toBe(45_000);
    expect(new Set(table.ids.map((id) => card(table, id).text)).size).toBe(5);
    expect(card(table)).toMatchObject({ joker: null, swapUntil: null, words: null, battle: null, entry: { texts: [''], maxLength: 100 } });
    expect(table.answer('p1', ['всего четыре слова тут'])).toBe('INVALID_ANSWER');
    table.answerAll();
    expect(table.view().game.trip!.step).toMatchObject({ kind: 'choice', durationMs: 75_000 });
    const tasks = table.ids.map((id) => card(table, id).text);
    expect(new Set(tasks).size).toBe(2);
    expect(card(table)).toMatchObject({ entry: null, battle: null, words: { picked: [], ready: false, common } });
    expect(card(table).words!.dealt).toHaveLength(DEALT_WORDS);
    expect(table.answer('p1', ['кот'])).toBe('INVALID_ANSWER');
    table.answerAll();
    expect(table.view().game.trip!.step).toMatchObject({ kind: 'choice', durationMs: 20_000 });
    expect(card(table)).toMatchObject({ entry: null, words: null, battle: { number: 1, total: 2, outcome: null } });
    table.answerAll();
    expect(card(table).battle!.outcome!.voted).toBe(true);
    table.next();
    table.answerAll();
    table.next();
    expect(table.trip.step.kind).toBe('table');
  });

  it('nobody gets the words or the answers of another, or who wrote what', () => {
    const table = warmup();
    table.answer('p2', ['секретный ответ второго игрока за столом']);
    expect(JSON.stringify(table.view('p1'))).not.toMatch(/секретный|warmups|spare|seed/);
    table.answerAll();
    const hands = data(table).building!.hands;
    table.answer('p2', [2, 0, 1]);
    expect(card(table, 'p2').words).toMatchObject({ picked: [2, 0, 1], ready: true });
    expect(card(table, 'p1').words!.dealt).toEqual(hands.p1!.dealt);
    const only = hands.p2!.dealt.find((word) => !hands.p1!.dealt.includes(word) && word.length > 6)!;
    expect(JSON.stringify(card(table, 'p1'))).not.toContain(only);
    expect(card(table, null)).toMatchObject({ text: '', words: null, entry: null });
    table.answerAll();
    expect(JSON.stringify(card(table, 'p1'))).not.toMatch(/authorId|"p2"/);
  });

  it('the time runs out: drafts count, and with nothing written there are the spare words', () => {
    const table = warmup();
    table.send('p1', { type: 'draft', step: table.trip.step.id, texts: ['жираф'] });
    table.wait(45_000);
    const hands = Object.entries(data(table).building!.hands);
    expect(hands.filter(([, { dealt }]) => dealt.includes('жираф')).map(([id]) => id)).toHaveLength(1);
    expect(hands.find(([id]) => id === 'p1')![1].dealt).not.toContain('жираф');
    expect(table.send('p1', { type: 'draft', step: table.trip.step.id, texts: [0, 1] })).toBe('ok');
    expect(card(table).words).toMatchObject({ picked: [0, 1], ready: false });
    table.wait(75_000);
    expect(data(table).battles).toHaveLength(1);
    expect(card(table).battle!.outcome).toMatchObject({ authors: ['p1'], voted: false });
  });

  it('nobody puts anything together: the card ends', () => {
    const table = warmup();
    table.wait(45_000 + 75_000);
    expect(table.trip.step.kind).toBe('reveal');
    expect(card(table).battle).toBeNull();
    expect(table.next()).toBe('ok');
    expect(table.trip.step.kind).toBe('table');
  });

  it('somebody leaves at each step: the others go on', () => {
    for (const steps of [0, 1, 2]) {
      const table = warmup(5);
      for (let i = 0; i < steps; i++) table.answerAll();
      table.leave('p3');
      expect(() => table.finish()).not.toThrow();
    }
  });

  it('a trip of nothing else, for ten, with parents: old questions come again when there are no new ones', () => {
    const table = warmup(10, { level: 0 });
    table.finish();
    expect(table.view().game.results!.stops).toBe(6);
  });

  it('anonymous votes: how many, never who', () => {
    const table = warmup(4, { anonymous: true });
    for (let i = 0; i < 3; i++) table.answerAll();
    expect(card(table).battle!.outcome).toMatchObject({ votes: null, voted: true });
  });

  it('new questions first, and none above the level', () => {
    const seen = content.remix.questions.map(({ id }) => id).filter((id) => id !== 'remix.3');
    const players = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id }));
    for (let seed = 1; seed <= 20; seed++) {
      const { ids } = dealRemix(content, 'x', 0, { except: new Set(), seen }, players, seeded(seed));
      expect(ids).toContain('remix.3');
      const levels = ids.map((id) => [...content.remix.questions, ...content.remix.warmups].find((prompt) => prompt.id === id)!.level);
      expect(levels.every((level) => level === 0)).toBe(true);
    }
  });
});
