// A drawing while a finger makes it: pure, without the screen (DrawingPad.tsx).
import { countPoints, DRAWING_LIMITS, packPoints, type Drawing, type DrawingLine, type DrawingPoint } from '@party/shared';

export interface Sketch {
  drawing: Drawing;
  /** What "erase everything" took away: the next "undo" brings it back. */
  erased: Drawing | null;
}

export const sketchOf = (drawing: Drawing): Sketch => ({ drawing, erased: null });
export const withLine = ({ drawing }: Sketch, line: DrawingLine): Sketch => sketchOf([...drawing, line]);
export const eraseAll = ({ drawing }: Sketch): Sketch => ({ drawing: [], erased: drawing });
export const canUndo = ({ drawing, erased }: Sketch): boolean => drawing.length > 0 || erased !== null;
export const undo = ({ drawing, erased }: Sketch): Sketch => sketchOf(erased ?? drawing.slice(0, -1));

/** With fewer points left than this a new line would only be a stump. */
const FEWEST_POINTS = 20;

/** How many points the next line may have; 0: the drawing is full. */
export function pointsLeft(drawing: Drawing): number {
  const left = DRAWING_LIMITS.points - drawing.reduce((sum, [, , points]) => sum + countPoints(points), 0);
  return drawing.length < DRAWING_LIMITS.lines && left >= FEWEST_POINTS ? left : 0;
}

/** Shares of the picture's width; neither can be seen on a phone. */
const CLOSEST = 0.003;
const TOLERANCE = 0.0015;

const distance = (dx: number, dy: number) => Math.hypot(dx, dy);

/** Where a finger has been. */
export interface Trace {
  /** The beginning, thinned for good: otherwise a long line would be slower with every move. */
  settled: readonly DrawingPoint[];
  /** The rest, as it came. */
  fresh: readonly DrawingPoint[];
}

export const NEW_TRACE: Trace = { settled: [], fresh: [] };
const MOST_FRESH = 100;

/** The finger went on: without the points almost on top of the one before. `aspect`: height / width. */
export function follow({ settled, fresh }: Trace, next: readonly DrawingPoint[], aspect: number): Trace {
  const points = [...fresh];
  for (const point of next) {
    const last = points.at(-1);
    if (!last || distance(point.x - last.x, (point.y - last.y) * aspect) >= CLOSEST) points.push(point);
  }
  if (points.length <= MOST_FRESH) return { settled, fresh: points };
  return { settled: [...settled, ...thin(points, aspect).slice(0, -1)], fresh: points.slice(-1) };
}

/** Only the points that give the line its shape (Ramer–Douglas–Peucker): a straight one needs two. */
export function thin(points: readonly DrawingPoint[], aspect: number): DrawingPoint[] {
  const kept = new Set([0, points.length - 1]);
  const parts: [from: number, to: number][] = [[0, points.length - 1]];
  for (let part = parts.pop(); part; part = parts.pop()) {
    const [from, to] = part;
    let farthest = -1;
    let most = TOLERANCE;
    for (let i = from + 1; i < to; i++) {
      const away = distanceToSegment(points[i]!, points[from]!, points[to]!, aspect);
      if (away > most) [farthest, most] = [i, away];
    }
    if (farthest === -1) continue;
    kept.add(farthest);
    parts.push([from, farthest], [farthest, to]);
  }
  return points.filter((_, i) => kept.has(i));
}

/** To the nearest place between `a` and `b`: they may be the same point (a circle). */
function distanceToSegment(point: DrawingPoint, a: DrawingPoint, b: DrawingPoint, aspect: number): number {
  const [bx, by] = [b.x - a.x, (b.y - a.y) * aspect];
  const [px, py] = [point.x - a.x, (point.y - a.y) * aspect];
  const length = bx * bx + by * by;
  const along = length === 0 ? 0 : Math.min(Math.max((px * bx + py * by) / length, 0), 1);
  return distance(px - along * bx, py - along * by);
}

/** The line as it is sent; null: more than `most` points. */
export function lineFrom({ settled, fresh }: Trace, color: number, width: number, aspect: number, most: number): DrawingLine | null {
  const points = [...settled, ...thin(fresh, aspect)];
  return points.length > 0 && points.length <= most ? [color, width, packPoints(points)] : null;
}
