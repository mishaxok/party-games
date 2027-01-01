// Pulling and squeezing a picture: pure, without the screen (Stretched.tsx, StretchPad.tsx).
import { packPoints, PLAIN_WARP, unpackPoints, WARP_SIDE, type DrawingPoint, type Warp } from '@party/shared';

export const STRETCH_TOOLS = ['pull', 'grow', 'shrink', 'twirl'] as const;
export type StretchTool = (typeof STRETCH_TOOLS)[number];

/** A warp to count with: x and y of the place that is seen at each point of the grid, row by row. */
export type Grid = Float32Array;

export function gridOf(warp: Warp): Grid {
  const grid = new Float32Array(2 * WARP_SIDE ** 2);
  for (const [i, { x, y }] of unpackPoints(warp).entries()) grid.set([x, y], 2 * i);
  return grid;
}
export const warpOf = (grid: Grid): Warp => packPoints(Array.from({ length: WARP_SIDE ** 2 }, (_, i) => ({ x: grid[2 * i]!, y: grid[2 * i + 1]! })));

const LAST = WARP_SIDE - 1;

/** A value of the grid; outside of it, as if the slope at the edge went on. */
function valueAt(grid: Grid, column: number, row: number, axis: 0 | 1): number {
  if (column < 0) return 2 * valueAt(grid, 0, row, axis) - valueAt(grid, -column, row, axis);
  if (column > LAST) return 2 * valueAt(grid, LAST, row, axis) - valueAt(grid, 2 * LAST - column, row, axis);
  if (row < 0) return 2 * valueAt(grid, column, 0, axis) - valueAt(grid, column, -row, axis);
  if (row > LAST) return 2 * valueAt(grid, column, LAST, axis) - valueAt(grid, column, 2 * LAST - row, axis);
  return grid[2 * (row * WARP_SIDE + column) + axis]!;
}

/** Through four values in a row (Catmull–Rom): "in proportion" would blur the face a little with every move of the finger. */
const between = (a: number, b: number, c: number, d: number, t: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

const inside = (share: number) => Math.min(Math.max(share, 0), 1);

/** What is seen at any place, not only at the points of the grid. */
function seenAt(grid: Grid, x: number, y: number, axis: 0 | 1): number {
  const [gx, gy] = [inside(x) * LAST, inside(y) * LAST];
  const [column, row] = [Math.min(Math.floor(gx), LAST - 1), Math.min(Math.floor(gy), LAST - 1)];
  const inRow = (r: number) =>
    between(valueAt(grid, column - 1, r, axis), valueAt(grid, column, r, axis), valueAt(grid, column + 1, r, axis), valueAt(grid, column + 2, r, axis), gx - column);
  return inside(between(inRow(row - 1), inRow(row), inRow(row + 1), inRow(row + 2), gy - row));
}

/** How far a finger reaches: a share of the shorter side. */
const REACH = 0.34;
/** The edges stay where they are, and what is so close to them moves less: nothing is torn off. */
const EDGE = 0.1;
/** For every second that the finger stays. */
const SPEED = { grow: 1.1, shrink: 1.1, twirl: 2.2 };
/** A phone that hangs for a moment must not jump. */
const LONGEST_STEP = 0.1;

const smooth = (share: number) => share * share * (3 - 2 * share);

/**
 * The picture after a finger at `at` has moved by `move` (`pull`), or has stayed there for `seconds` (the others).
 * `aspect`: height / width.
 */
export function stretched(grid: Grid, tool: StretchTool, at: DrawingPoint, { move, seconds }: { move: DrawingPoint; seconds: number }, aspect: number): Grid {
  const reach = REACH * Math.min(1, aspect);
  const time = Math.min(seconds, LONGEST_STEP);
  const next = new Float32Array(grid);
  for (let row = 0; row < WARP_SIDE; row++) {
    for (let column = 0; column < WARP_SIDE; column++) {
      const [x, y] = [column / LAST, row / LAST];
      // In shares of the width: a circle on the screen is a circle here.
      const [dx, dy] = [x - at.x, (y - at.y) * aspect];
      const away = Math.hypot(dx, dy) / reach;
      if (away >= 1) continue;
      const force = smooth(1 - away) * smooth(Math.min(1, Math.min(x, 1 - x, y, 1 - y) / EDGE));
      if (force === 0) continue;
      let from = { x: x - move.x * force, y: y - move.y * force };
      if (tool === 'twirl') {
        const [cos, sin] = [Math.cos(SPEED.twirl * time * force), Math.sin(SPEED.twirl * time * force)];
        from = { x: at.x + dx * cos + dy * sin, y: at.y + (dy * cos - dx * sin) / aspect };
      } else if (tool !== 'pull') {
        const scale = 1 + (tool === 'grow' ? -1 : 1) * SPEED[tool] * time * force;
        from = { x: at.x + dx * scale, y: at.y + (dy * scale) / aspect };
      }
      const i = 2 * (row * WARP_SIDE + column);
      next[i] = seenAt(grid, from.x, from.y, 0);
      next[i + 1] = seenAt(grid, from.x, from.y, 1);
    }
  }
  return next;
}

/** A picture as a canvas gives it. */
export interface Pixels {
  width: number;
  height: number;
  /** Red, green, blue, opacity. */
  data: Uint8ClampedArray;
}

const wholePixels = ({ data, width, height }: Pixels) => new Uint32Array(data.buffer, data.byteOffset, width * height);

/** Two of a pixel's four bytes at once, the first and the third: `share` (of 256) of `b`, the rest of `a`. */
const mix = (a: number, b: number, share: number) => ((Math.imul(a, 256 - share) + Math.imul(b, share) + 0x800080) >>> 8) & 0xff00ff;
const PAIR = 0xff00ff;

/**
 * `photo` seen through the grid, painted over the whole of `target`, which may be smaller. In whole numbers and two
 * colours at a time: it is done for every pixel while a finger moves, and byte by byte it took twice as long.
 */
export function paintStretched(photo: Pixels, grid: Grid, target: Pixels): void {
  const { width, height } = target;
  const from = wholePixels(photo);
  const to = wholePixels(target);
  const wide = photo.width;
  // In 1/256 of a pixel.
  const right = (wide - 1) * 256;
  const bottom = (photo.height - 1) * 256;
  const line = new Float64Array(2 * WARP_SIDE);
  const perX = LAST / Math.max(width - 1, 1);
  const perY = LAST / Math.max(height - 1, 1);
  let at = 0;
  for (let y = 0; y < height; y++) {
    const gy = y * perY;
    const row = Math.min(Math.floor(gy), LAST - 1);
    const down = gy - row;
    const above = 2 * row * WARP_SIDE;
    for (let i = 0; i < line.length; i += 2) {
      line[i] = (grid[above + i]! * (1 - down) + grid[above + line.length + i]! * down) * right;
      line[i + 1] = (grid[above + i + 1]! * (1 - down) + grid[above + line.length + i + 1]! * down) * bottom;
    }
    for (let x = 0; x < width; x++) {
      const gx = x * perX;
      const column = Math.min(gx | 0, LAST - 1);
      const along = gx - column;
      const i = 2 * column;
      const fromX = (line[i]! + (line[i + 2]! - line[i]!) * along + 0.5) | 0;
      const fromY = (line[i + 1]! + (line[i + 3]! - line[i + 1]!) * along + 0.5) | 0;
      const partX = fromX & 255;
      const partY = fromY & 255;
      const a = (fromY >> 8) * wide + (fromX >> 8);
      // At the very edge there is no next pixel, and its share is 0.
      const nextX = partX === 0 ? 0 : 1;
      const nextY = partY === 0 ? 0 : wide;
      const one = from[a]!;
      const two = from[a + nextX]!;
      const three = from[a + nextY]!;
      const four = from[a + nextY + nextX]!;
      const odd = mix(mix(one & PAIR, two & PAIR, partX), mix(three & PAIR, four & PAIR, partX), partY);
      const even = mix(mix((one >>> 8) & PAIR, (two >>> 8) & PAIR, partX), mix((three >>> 8) & PAIR, (four >>> 8) & PAIR, partX), partY);
      to[at++] = odd | (even << 8);
    }
  }
}

/** What "undo" can go back to. */
export interface Stretching {
  warp: Warp;
  before: readonly Warp[];
}
const MOST_STEPS = 50;

export const stretchingOf = (warp: Warp): Stretching => ({ warp, before: [] });
export const withWarp = ({ warp, before }: Stretching, next: Warp): Stretching => (next === warp ? { warp, before } : { warp: next, before: [...before, warp].slice(-MOST_STEPS) });
export const undoStretch = ({ warp, before }: Stretching): Stretching => ({ warp: before.at(-1) ?? warp, before: before.slice(0, -1) });
export const isPlain = (warp: Warp): boolean => warp === PLAIN_WARP;
