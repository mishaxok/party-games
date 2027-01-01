import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Table } from './table.fixture.js';
import { WAIT_OFFLINE_MS } from './trip.js';
import { playWriting, type WritingView } from './writing.fixture.js';

describe('texts on a card', () => {
  let table: Table;
  let stopWriting: () => void;
  beforeEach(() => {
    stopWriting = playWriting();
    table = new Table(4);
    table.start();
    table.next();
  });
  afterEach(() => stopWriting());

  const draft = (id: string, ...texts: unknown[]) => table.send(id, { type: 'draft', step: table.trip.step.id, texts });
  const send = (id: string, ...texts: unknown[]) => table.send(id, { type: 'answer', step: table.trip.step.id, answer: texts });
  const card = (id: string | null = 'p1') => table.view(id).game.trip!.card! as unknown as WritingView & { answered: { count: number } };
  const kind = () => table.trip.step.kind;

  it('a draft comes back to its author only, and is not an answer yet', () => {
    expect(draft('p1', ' мурлыка ', '')).toBe('ok');
    expect(card('p1').entry).toEqual({ texts: ['мурлыка', ''], ready: false, maxLength: 40 });
    expect(card('p1').answered.count).toBe(0);
    expect(card('p2').entry).toEqual({ texts: ['', ''], ready: false, maxLength: 40 });
    expect(card(null).entry).toBeNull();
    for (const other of ['p2', null]) expect(JSON.stringify(table.view(other))).not.toContain('мурлыка');
  });

  it('the time is over: the last draft counts, and half of the texts too', () => {
    draft('p1', 'кот', 'п');
    draft('p1', 'кот', 'пёс');
    draft('p2', '', 'ёж');
    draft('p3', ' ', '');
    table.wait(60_000);
    expect(kind()).toBe('reveal');
    expect(card('p4').texts).toEqual({ p1: ['кот', 'пёс'], p2: ['', 'ёж'] });
    expect(card().answered.count).toBe(2);
    expect(table.trip.scores).toEqual({ p1: 100, p2: 100 });
  });

  it('"Ready" needs all the texts; everybody is ready: no more waiting', () => {
    expect(send('p1', 'кот', ' ')).toBe('INVALID_ANSWER');
    expect(send('p1', 'кот', 'пёс')).toBe('ok');
    expect(card().entry).toMatchObject({ ready: true });
    for (const id of ['p2', 'p3', 'p4']) send(id, 'а', 'б');
    expect(kind()).toBe('reveal');
  });

  it('whoever changes the answer is waited for again', () => {
    for (const id of ['p1', 'p2', 'p3']) send(id, 'кот', 'пёс');
    draft('p1', 'кот', 'пёс');
    expect(card().answered.count).toBe(2);
    send('p4', 'а', 'б');
    expect(kind()).toBe('choice');
    // Erased and not written anew: what was sent stays.
    draft('p1', 'кит', '');
    expect(card().entry).toMatchObject({ texts: ['кит', ''], ready: false });
    table.wait(60_000);
    expect(card().texts!.p1).toEqual(['кит', 'пёс']);
  });

  it('the draft of a lost phone counts, and is there when it comes back', () => {
    draft('p1', 'кот', '');
    table.drop('p1');
    table.comeBack('p1');
    expect(card().entry!.texts).toEqual(['кот', '']);
    table.drop('p1');
    for (const id of ['p2', 'p3', 'p4']) send(id, 'а', 'б');
    expect(kind()).toBe('choice');
    table.wait(WAIT_OFFLINE_MS);
    expect(kind()).toBe('reveal');
    expect(card('p2').texts!.p1).toEqual(['кот', '']);
  });

  it('refuses what is not the texts of this step', () => {
    for (const bad of [undefined, 'кот', {}, [], ['кот'], ['кот', 'пёс', 'ёж'], ['кот', 1], ['кот', 'я'.repeat(41)]]) {
      expect(table.send('p1', { type: 'draft', step: table.trip.step.id, texts: bad }), JSON.stringify(bad)).toBe('INVALID_ANSWER');
      expect(table.send('p1', { type: 'answer', step: table.trip.step.id, answer: bad }), JSON.stringify(bad)).toBe('INVALID_ANSWER');
    }
    expect(draft('__proto__', 'кот', 'пёс')).toBe('INVALID_ANSWER');
    const { id } = table.trip.step;
    table.wait(60_000);
    expect(table.send('p1', { type: 'draft', step: id, texts: ['кот', 'пёс'] })).toBe('STEP_OVER');
  });

  it('a card without texts takes no drafts', () => {
    stopWriting();
    table = new Table(4);
    table.start();
    table.next();
    expect(draft('p1', 'кот')).toBe('INVALID_ANSWER');
    table.toCard('hero');
    expect(draft('p1', 'кот')).toBe('INVALID_ANSWER');
  });

  it('for the titles: the same texts again are not a change', () => {
    const changes = () => table.trip.current!.answering.p1!.changes;
    send('p1', 'кот', 'пёс');
    send('p1', 'кот', 'пёс');
    expect(changes()).toBe(0);
    send('p1', 'кот', 'ёж');
    expect(changes()).toBe(1);
  });

  it('the texts are gone with the card: nothing of them is kept', () => {
    send('p1', 'первый секрет', 'второй секрет');
    draft('p2', 'третий секрет', '');
    table.wait(60_000);
    expect(JSON.stringify(table.room)).toContain('секрет');
    table.next();
    expect(JSON.stringify(table.room)).not.toContain('секрет');
  });
});
