import { describe, expect, it } from 'vitest';
import type { WhoContextCard, WhoSettings } from '@party/shared';
import type { ContextData } from './cards/context.js';
import { contextPoints } from './scoring.js';
import { PLAIN, Table } from './table.fixture.js';

function writing(players = 4, settings: Partial<WhoSettings> = {}, seed = 1): Table {
  const table = new Table(players, { ...PLAIN, context: true, length: 'long', final: false, ...settings }, seed);
  expect(table.start()).toBe('ok');
  table.toCard('context');
  return table;
}
const card = (table: Table, id: string | null = 'p1') => table.view(id).game.trip!.card as WhoContextCard;
const data = (table: Table) => table.trip.current!.data as ContextData;

describe('points of a headline', () => {
  it('are its share of the votes, and half of them for the answer', () => {
    expect(contextPoints(1, 4, 4)).toEqual({ author: 750, victim: 400 });
    expect(contextPoints(2, 4, 4)).toEqual({ author: 1500, victim: 750 });
    expect(contextPoints(4, 4, 4)).toEqual({ author: 2250, victim: 1150 }); // no more than that
    expect(contextPoints(0, 4, 4)).toEqual({ author: 0, victim: 0 });
    expect(contextPoints(0, 0, 3)).toEqual({ author: 0, victim: 0 });
    expect(contextPoints(0, 0, 1)).toEqual({ author: 750, victim: 400 });
  });
});

describe('"out of context"', () => {
  it('an answer, a headline for another one, the votes', () => {
    const table = writing(5);
    expect(table.view().game.trip!.step.durationMs).toBe(45_000);
    expect(new Set(table.ids.map((id) => card(table, id).text)).size).toBe(5);
    expect(card(table)).toMatchObject({ joker: null, swapUntil: null, quote: null, pairs: null, entry: { maxLength: 80 } });
    table.answerAll();
    expect(table.view().game.trip!.step.durationMs).toBe(60_000);
    const victims = table.ids.map((id) => card(table, id).quote!.playerId);
    expect([...victims].sort()).toEqual(table.ids); // everybody's answer goes to somebody
    victims.forEach((victim, i) => expect(victim).not.toBe(table.ids[i]));
    expect(card(table)).toMatchObject({ text: '', quote: { answer: `answer of ${victims[0]}` }, entry: { texts: [''], maxLength: 60 } });
    table.answerAll();
    expect(table.view().game.trip!.step).toMatchObject({ kind: 'choice', durationMs: 30_000 });
    expect(card(table).pairs).toHaveLength(5);
    expect(card(table).own).toHaveLength(2);
    for (const i of card(table).own) expect(table.answer('p1', i)).toBe('INVALID_ANSWER');
    for (const bad of [-1, 5, 0.5, 'p2', '0']) expect(table.answer('p1', bad)).toBe('INVALID_ANSWER');
    table.answerAll();
    const { outcome, pairs, points } = card(table);
    expect(outcome!.counts.reduce((sum, n) => sum + n)).toBe(5);
    pairs!.forEach(({ headline }, i) => expect(headline).toBe(`headline of ${outcome!.authors[i]}`));
    expect(Object.values(points!).some((n) => n > 0)).toBe(true);
    table.next();
    expect(table.trip.step.kind).toBe('table');
  });

  it('before the reveal nobody is told the question of another, or who wrote a headline', () => {
    const table = writing();
    const questions = Object.fromEntries(table.ids.map((id) => [id, card(table, id).text]));
    const seen = (id: string | null) => JSON.stringify(card(table, id));
    const others = (id: string) => table.ids.filter((other) => other !== id).map((other) => questions[other]!);
    const check = () => {
      for (const id of table.ids) for (const question of others(id)) expect(seen(id)).not.toContain(question);
      for (const id of [...table.ids, null]) expect(seen(id)).not.toMatch(/circle|places|authorId|"authors"/);
    };
    check();
    table.answer('p2', ['тайный ответ']);
    expect(seen('p1')).not.toContain('тайный');
    table.answerAll();
    check();
    expect(card(table, null)).toMatchObject({ text: '', quote: null, entry: null, pairs: null });
    table.answerAll();
    check();
    expect(card(table, null)).toMatchObject({ own: [], canVote: false, outcome: null });
    table.answerAll();
    expect(card(table).outcome!.questions.sort()).toEqual(Object.values(questions).sort());
  });

  it('the order of the pairs is not the order of the answers: it would tell the authors', () => {
    let next = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const table = writing(6, {}, seed);
      table.answerAll();
      table.answerAll();
      const { pairs } = data(table);
      if (pairs.every(({ victimId }, i) => victimId === pairs[(i + 1) % pairs.length]!.authorId)) next++;
    }
    expect(next).toBeLessThan(5);
  });

  it('whoever has not answered writes a headline too; their own answer is nobody’s', () => {
    const table = writing(4);
    for (const id of ['p1', 'p2']) table.answer(id, [`answer of ${id}`]);
    table.wait(45_000);
    expect(card(table, 'p1').quote!.playerId).toBe('p2');
    expect(card(table, 'p2').quote!.playerId).toBe('p1');
    for (const id of ['p3', 'p4']) expect(['p1', 'p2']).toContain(card(table, id).quote!.playerId);
    table.answerAll();
    expect(card(table).pairs).toHaveLength(4);
    table.answerAll();
    expect(card(table).outcome!.voted).toBe(true);
  });

  it('too few answers, no headlines or only one: the card ends', () => {
    const one = writing();
    one.answer('p1', ['один']);
    one.wait(45_000);
    expect(one.trip.step.kind).toBe('reveal');
    expect(card(one)).toMatchObject({ pairs: null, outcome: null, points: {} });
    const silent = writing();
    silent.answerAll();
    silent.wait(60_000);
    expect(silent.trip.step.kind).toBe('reveal');
    expect(card(silent).pairs).toBeNull();
    const single = writing();
    single.answerAll();
    single.send('p1', { type: 'draft', step: single.trip.step.id, texts: ['черновик'] });
    single.wait(60_000);
    expect(card(single)).toMatchObject({ pairs: [{ headline: 'черновик' }], outcome: { voted: false }, points: { p1: 750 } });
    for (const table of [one, silent, single]) expect(table.next()).toBe('ok');
  });

  it('somebody leaves at each step: the others go on', () => {
    for (let steps = 0; steps <= 3; steps++) {
      const table = writing(5);
      for (let i = 0; i < steps; i++) table.answerAll();
      table.leave('p3');
      expect(() => table.finish()).not.toThrow();
    }
  });

  it('ten players: more time to read; a trip of nothing else does not run out of questions', () => {
    const table = writing(10);
    table.answerAll();
    table.answerAll();
    expect(table.view().game.trip!.step.durationMs).toBe(38_000);
    table.finish();
    expect(table.view().game.results!.stops).toBe(6);
  });

  it('never with parents; anonymous votes: how many, never who', () => {
    const table = new Table(4, { ...PLAIN, context: true, length: 'long', level: 0 });
    table.start();
    expect(table.trip.plan.flatMap((stop) => stop.cards.map(({ type }) => type))).not.toContain('context');
    const anonymous = writing(4, { anonymous: true });
    for (let i = 0; i < 3; i++) anonymous.answerAll();
    expect(card(anonymous).outcome).toMatchObject({ votes: null, voted: true });
  });
});
