import { describe, expect, it } from 'vitest';
import { isWarp, PLAIN_WARP, WARP_SIDE } from '@party/shared';
import { gridOf, isPlain, paintStretched, stretched, STRETCH_TOOLS, stretchingOf, undoStretch, warpOf, withWarp, type Grid, type Pixels } from './stretch';

const plain = gridOf(PLAIN_WARP);
const MIDDLE = { x: 0.5, y: 0.5 };
const still = { move: { x: 0, y: 0 }, seconds: 0.1 };
/** The place seen at the nearest point of the grid. */
const seen = (grid: Grid, x: number, y: number) => {
  const i = 2 * (Math.round(y * (WARP_SIDE - 1)) * WARP_SIDE + Math.round(x * (WARP_SIDE - 1)));
  return { x: grid[i]!, y: grid[i + 1]! };
};
/** So many frames of a finger that stays. */
const hold = (tool: 'grow' | 'shrink' | 'twirl', frames = 30, aspect = 1) =>
  Array.from({ length: frames }).reduce<Grid>((grid) => stretched(grid, tool, MIDDLE, { move: { x: 0, y: 0 }, seconds: 1 / 60 }, aspect), plain);

describe('a finger on the face', () => {
  it('that has not moved pulls nothing, and the plain face stays plain', () => {
    expect(warpOf(plain)).toBe(PLAIN_WARP);
    expect(warpOf(stretched(plain, 'pull', MIDDLE, still, 1))).toBe(PLAIN_WARP);
  });

  it('pulls along what was under it, and nothing far away', () => {
    const grid = stretched(plain, 'pull', { x: 0.4, y: 0.5 }, { move: { x: 0.1, y: 0 }, seconds: 0 }, 1);
    expect(seen(grid, 0.4, 0.5).x).toBeLessThan(0.34);
    expect(seen(grid, 0.4, 0.5).y).toBeCloseTo(seen(plain, 0.4, 0.5).y, 3);
    expect(seen(grid, 0.9, 0.5)).toEqual(seen(plain, 0.9, 0.5));
  });

  it('makes bigger, smaller, turns; longer is more', () => {
    const fromMiddle = (grid: Grid) => seen(grid, 0.6, 0.5).x - 0.5;
    const before = fromMiddle(plain);
    expect(fromMiddle(hold('grow'))).toBeLessThan(before * 0.9);
    expect(fromMiddle(hold('grow', 60))).toBeLessThan(fromMiddle(hold('grow')));
    expect(fromMiddle(hold('shrink'))).toBeGreaterThan(before * 1.1);
    expect(Math.abs(seen(hold('twirl'), 0.6, 0.5).y - seen(plain, 0.6, 0.5).y)).toBeGreaterThan(0.03);
  });

  it('a phone that hung for a while does not jump', () => {
    const wait = (seconds: number) => warpOf(stretched(plain, 'grow', MIDDLE, { move: { x: 0, y: 0 }, seconds }, 1));
    expect(wait(60)).toBe(wait(0.1));
  });

  it.each(STRETCH_TOOLS)('whatever "%s" does for long, it can be sent, and the edges stay', (tool) => {
    for (const aspect of [0.75, 4 / 3]) {
      let grid = plain;
      for (let i = 0; i < 300; i++) {
        const at = { x: (i * 0.37) % 1, y: (i * 0.61) % 1 };
        grid = stretched(grid, tool, at, { move: { x: 0.2, y: -0.15 }, seconds: 0.1 }, aspect);
      }
      expect(isWarp(warpOf(grid))).toBe(true);
      for (const share of [0, 0.3, 1]) {
        for (const [x, y] of [[0, share], [1, share], [share, 0], [share, 1]] as const) expect(seen(grid, x, y)).toEqual(seen(plain, x, y));
      }
    }
  });

  it('a hundred small moves do not blur the face: as far as one way there and back', () => {
    let grid = plain;
    for (let i = 0; i < 50; i++) grid = stretched(grid, 'pull', MIDDLE, { move: { x: 0.002, y: 0 }, seconds: 0 }, 1);
    for (let i = 0; i < 50; i++) grid = stretched(grid, 'pull', MIDDLE, { move: { x: -0.002, y: 0 }, seconds: 0 }, 1);
    const worst = Math.max(...grid.map((value, i) => Math.abs(value - plain[i]!)));
    expect(worst).toBeLessThan(0.01);
  });
});

describe('painting', () => {
  const pixels = (width: number, height: number, colour: (x: number, y: number) => number): Pixels => {
    const data = new Uint8ClampedArray(4 * width * height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([colour(x, y), 0, 0, 255], 4 * (y * width + x));
    return { width, height, data };
  };
  const empty = (width: number, height: number) => pixels(width, height, () => 7);

  it('the plain face is the photo itself, smaller too', () => {
    const photo = pixels(90, 120, (x, y) => x + y);
    const same = empty(90, 120);
    paintStretched(photo, plain, same);
    expect(Math.max(...same.data.map((value, i) => Math.abs(value - photo.data[i]!)))).toBeLessThanOrEqual(1);
    const small = empty(45, 60);
    paintStretched(photo, plain, small);
    expect(small.data[0]).toBe(0);
    expect(small.data.at(-4)).toBe(89 + 119);
    expect(small.data.at(-1)).toBe(255);
  });

  it('a border between two colours goes with the finger', () => {
    const photo = pixels(100, 100, (x) => (x < 50 ? 200 : 0));
    const target = empty(100, 100);
    paintStretched(photo, stretched(plain, 'pull', MIDDLE, { move: { x: 0.12, y: 0 }, seconds: 0 }, 1), target);
    expect(target.data[4 * (50 * 100 + 56)]).toBe(200);
    expect(target.data[4 * (3 * 100 + 56)]).toBe(0);
  });
});

it('undo goes back one touch at a time, also over "back to normal"', () => {
  const [one, two] = [warpOf(hold('grow')), warpOf(hold('twirl'))];
  let now = withWarp(withWarp(stretchingOf(PLAIN_WARP), one), two);
  // A touch that has changed nothing is no step.
  expect(withWarp(now, two)).toEqual(now);
  now = withWarp(now, PLAIN_WARP);
  expect(isPlain(now.warp)).toBe(true);
  now = undoStretch(now);
  expect(now.warp).toBe(two);
  now = undoStretch(undoStretch(now));
  expect(now).toEqual(stretchingOf(PLAIN_WARP));
  expect(undoStretch(now)).toEqual(now);
});
