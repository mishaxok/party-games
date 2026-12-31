import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DRAWING_COLORS, DRAWING_LIMITS, DRAWING_WIDTHS, MAX_DRAWING_BYTES, packPoints, type Drawing, type DrawingEntry, type DrawingLine } from '@party/shared';
import type { CardModule, CardView } from './cards/card.js';
import { artistsOf, drawingEntryOf, drawingOf, drawingsOf, isDrawn, newSketching, saveSketch, sendDrawing, withoutArtist, type Sketching } from './drawing.js';
import { Table } from './table.fixture.js';
import { playInstead } from './writing.fixture.js';

const dots = (count: number) => packPoints(Array.from({ length: count }, (_, i) => ({ x: i / count, y: 1 - i / count })));
const line = (points = 3, color = 2): DrawingLine => [color, 1, dots(points)];
const HAT: Drawing = [line(5, 0), line(2, 3)];

describe('what a phone sends as a drawing', () => {
  it('lines of known colours and thickness, up to the limits', () => {
    expect(drawingOf([])).toEqual([]);
    expect(drawingOf(HAT)).toEqual(HAT);
    const { lines, points } = DRAWING_LIMITS;
    expect(drawingOf(Array.from({ length: lines }, () => line(1)))).toHaveLength(lines);
    expect(drawingOf(Array.from({ length: lines + 1 }, () => line(1)))).toBeNull();
    expect(drawingOf([line(points)])).not.toBeNull();
    expect(drawingOf([line(points), line(1)])).toBeNull();
  });

  it('nothing else', () => {
    const wrong: unknown[] = [
      null, undefined, 'AAAA', 7, {}, { length: 1, 0: line() }, [null], [[]], ['AAAA'], [{ color: 1, width: 1, points: 'AAAA' }],
      [[0, 0]], [[0, 0, 'AAAA', 'more']], [[0, 0, '']], [[0, 0, 'AAA']], [[0, 0, '<b>!']], [[0, 0, ['AAAA']]],
      [[DRAWING_COLORS.length, 0, 'AAAA']], [[-1, 0, 'AAAA']], [[0.5, 0, 'AAAA']], [['0', 0, 'AAAA']], [[NaN, 0, 'AAAA']], [['constructor', 0, 'AAAA']],
      [[0, DRAWING_WIDTHS.length, 'AAAA']], [[0, null, 'AAAA']],
      [line(), [0, 0, 'A']],
    ];
    for (const value of wrong) expect(drawingOf(value), JSON.stringify(value)).toBeNull();
  });

  it('the biggest one is as big as promised', () => {
    const { lines, points } = DRAWING_LIMITS;
    const biggest = [...Array.from({ length: lines - 1 }, () => line(1)), line(points - lines + 1)];
    expect(drawingOf(biggest)).not.toBeNull();
    expect(JSON.stringify(biggest).length).toBeLessThan(MAX_DRAWING_BYTES);
  });
});

interface DrawingView {
  entry: DrawingEntry | null;
  drawings: Record<string, Drawing> | null;
}

/** Everybody draws for a minute; the first real card with it comes later. */
const drawingCard: CardModule<any, Sketching> = {
  type: 'vote',
  hasHero: false,
  begin: (_card, _hero, playerIds) => newSketching(playerIds),
  seconds: () => 60,
  waitsFor: artistsOf,
  hasAnswered: isDrawn,
  cannotDoWithout: () => null,
  submit: sendDrawing,
  draft: saveSketch,
  endStep: (data) => data,
  playerLeft: withoutArtist,
  leaders: () => [],
  score: () => ({}),
  facts: () => ({}),
  happenings: () => [],
  view(_card, data, playerId, revealed) {
    const own: DrawingView = { entry: drawingEntryOf(data, playerId), drawings: revealed ? drawingsOf(data) : null };
    return { type: 'vote', candidates: [], mine: null, counts: null, votes: null, ...own } as CardView;
  },
};

describe('drawings on a card', () => {
  let table: Table;
  let stop: () => void;
  beforeEach(() => {
    stop = playInstead(drawingCard);
    table = new Table(4);
    table.start();
    table.next();
  });
  afterEach(() => stop());

  const draft = (id: string, drawing: unknown) => table.send(id, { type: 'draft', step: table.trip.step.id, texts: drawing });
  const send = (id: string, drawing: unknown) => table.send(id, { type: 'answer', step: table.trip.step.id, answer: drawing });
  const card = (id: string | null = 'p1') => table.view(id).game.trip!.card! as unknown as DrawingView & { answered: { count: number } };

  it('a draft comes back to its author only, and is not an answer yet', () => {
    expect(card().entry).toEqual({ drawing: [], ready: false });
    expect(draft('p1', HAT)).toBe('ok');
    expect(card('p1').entry).toEqual({ drawing: HAT, ready: false });
    expect(card('p1').answered.count).toBe(0);
    for (const other of ['p2', null]) expect(JSON.stringify(table.view(other))).not.toContain(HAT[0]![2]);
    expect(card(null).entry).toBeNull();
  });

  it('the time is over: the last draft counts, whoever has drawn nothing has no drawing', () => {
    draft('p1', [line()]);
    draft('p1', HAT);
    draft('p2', []);
    table.wait(60_000);
    expect(table.trip.step.kind).toBe('reveal');
    expect(card('p4').drawings).toEqual({ p1: HAT });
  });

  it('"Ready" needs a line; everybody is ready: no more waiting', () => {
    expect(send('p1', [])).toBe('INVALID_ANSWER');
    for (const id of table.ids) expect(send(id, HAT)).toBe('ok');
    expect(table.trip.step.kind).toBe('reveal');
  });

  it('whoever changes the drawing is waited for again; wiped and not drawn anew, the sent one stays', () => {
    send('p1', HAT);
    expect(card().entry).toEqual({ drawing: HAT, ready: true });
    draft('p1', []);
    expect(card().entry).toEqual({ drawing: [], ready: false });
    for (const id of ['p2', 'p3', 'p4']) send(id, [line()]);
    expect(table.trip.step.kind).toBe('choice');
    table.wait(60_000);
    expect(card().drawings!.p1).toEqual(HAT);
  });

  it('something broken changes nothing', () => {
    draft('p1', HAT);
    expect(draft('p1', [[99, 0, 'AAAA']])).toBe('INVALID_ANSWER');
    expect(send('p1', 'AAAA')).toBe('INVALID_ANSWER');
    expect(card().entry!.drawing).toEqual(HAT);
    expect(sendDrawing(newSketching(['p1']), 'toString', HAT)).toBeNull();
    expect(saveSketch(newSketching(['p1']), 'p9', HAT)).toBeNull();
  });

  it('whoever leaves takes the drawing along', () => {
    send('p4', HAT);
    table.leave('p4');
    table.wait(60_000);
    expect(card().drawings).toEqual({});
  });
});
