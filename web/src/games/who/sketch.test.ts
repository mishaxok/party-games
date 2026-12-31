import { describe, expect, it } from 'vitest';
import { countPoints, DRAWING_LIMITS, packPoints, unpackPoints, type DrawingLine, type DrawingPoint } from '@party/shared';
import { canUndo, eraseAll, follow, lineFrom, NEW_TRACE, pointsLeft, sketchOf, thin, undo, withLine } from './sketch';

const dot: DrawingLine = [0, 0, packPoints([{ x: 0.5, y: 0.5 }])];
const other: DrawingLine = [1, 2, packPoints([{ x: 0.1, y: 0.1 }])];
const long = (points: number): DrawingLine => [0, 0, packPoints(Array.from({ length: points }, () => ({ x: 0, y: 0 })))];

describe('undo', () => {
  it('takes the last line away', () => {
    const sketch = withLine(withLine(sketchOf([]), dot), other);
    expect(undo(sketch).drawing).toEqual([dot]);
    expect(undo(undo(sketch)).drawing).toEqual([]);
    expect(canUndo(undo(undo(sketch)))).toBe(false);
  });

  it('brings back everything that was erased, until something new is drawn', () => {
    const erased = eraseAll(sketchOf([dot, other]));
    expect(erased.drawing).toEqual([]);
    expect(undo(erased)).toEqual(sketchOf([dot, other]));
    expect(undo(withLine(erased, dot)).drawing).toEqual([]);
  });
});

describe('thinning', () => {
  it('leaves two points of a straight line, and the corners of others', () => {
    const straight = Array.from({ length: 100 }, (_, i) => ({ x: i / 100, y: i / 200 }));
    expect(thin(straight, 1)).toEqual([straight[0], straight[99]]);
    const corner = [{ x: 0, y: 0 }, { x: 0.25, y: 0 }, { x: 0.5, y: 0 }, { x: 0.5, y: 0.25 }, { x: 0.5, y: 0.5 }];
    expect(thin(corner, 1)).toEqual([corner[0], corner[2], corner[4]]);
    expect(thin([corner[0]!], 1)).toEqual([corner[0]]);
    expect(thin([], 1)).toEqual([]);
  });

  it('a circle stays round, with far fewer points', () => {
    const at = (i: number): DrawingPoint => ({ x: 0.5 + 0.3 * Math.cos(i), y: 0.5 + 0.3 * Math.sin(i) });
    const circle = Array.from({ length: 361 }, (_, i) => at((i * Math.PI) / 180));
    const few = thin(circle, 1);
    expect(few.length).toBeLessThan(50);
    // The middle of every piece is still almost on the circle.
    for (let i = 1; i < few.length; i++) {
      const [a, b] = [few[i - 1]!, few[i]!];
      expect(Math.abs(Math.hypot((a.x + b.x) / 2 - 0.5, (a.y + b.y) / 2 - 0.5) - 0.3)).toBeLessThan(0.002);
    }
  });

  it('counts the height of the picture', () => {
    const bump = [{ x: 0, y: 0 }, { x: 0.5, y: 0.001 }, { x: 1, y: 0 }];
    expect(thin(bump, 1)).toHaveLength(2);
    expect(thin(bump, 3)).toHaveLength(3);
  });
});

it('a finger that stays where it is adds nothing', () => {
  const start = follow(NEW_TRACE, [{ x: 0.5, y: 0.5 }], 1);
  expect(follow(start, [{ x: 0.5005, y: 0.5 }, { x: 0.51, y: 0.5 }], 1).fresh).toEqual([{ x: 0.5, y: 0.5 }, { x: 0.51, y: 0.5 }]);
});

it('a long line keeps its beginning, its end and its shape, and only its last part is thinned again', () => {
  const at = (i: number): DrawingPoint => ({ x: i / 1000, y: 0.5 + 0.4 * Math.sin(i / 50) });
  let trace = NEW_TRACE;
  for (let i = 0; i <= 1000; i++) {
    trace = follow(trace, [at(i)], 1);
    expect(trace.fresh.length).toBeLessThanOrEqual(100);
  }
  const points = unpackPoints(lineFrom(trace, 0, 0, 1, 2000)![2]);
  expect(points.length).toBeLessThan(200);
  expect(points[0]!.x).toBeCloseTo(0, 3);
  expect(points.at(-1)!.x).toBeCloseTo(1, 3);
  for (const { x, y } of points) expect(y).toBeCloseTo(at(x * 1000).y, 2);
  for (let i = 1; i < points.length; i++) expect(points[i]!.x).toBeGreaterThan(points[i - 1]!.x); // no point twice
});

describe('the limits', () => {
  it('say how long the next line may be', () => {
    expect(pointsLeft([])).toBe(DRAWING_LIMITS.points);
    expect(pointsLeft([long(1500)])).toBe(DRAWING_LIMITS.points - 1500);
    expect(pointsLeft([long(DRAWING_LIMITS.points - 5)])).toBe(0);
    expect(pointsLeft(Array.from({ length: DRAWING_LIMITS.lines - 1 }, () => dot))).toBeGreaterThan(0);
    expect(pointsLeft(Array.from({ length: DRAWING_LIMITS.lines }, () => dot))).toBe(0);
  });

  it('a line that is too long is none', () => {
    const zigzag = { settled: [], fresh: Array.from({ length: 10 }, (_, i) => ({ x: i / 10, y: i % 2 })) };
    const line = lineFrom(zigzag, 2, 1, 1, 10)!;
    expect(line.slice(0, 2)).toEqual([2, 1]);
    expect(countPoints(line[2])).toBe(10);
    expect(unpackPoints(line[2])[1]!.y).toBe(1);
    expect(lineFrom(zigzag, 2, 1, 1, 9)).toBeNull();
    expect(lineFrom(NEW_TRACE, 2, 1, 1, 9)).toBeNull();
  });
});
