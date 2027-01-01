import { expect, it } from 'vitest';
import { packPoints, unpackPoints } from './drawing.js';
import { isWarp, PLAIN_WARP, WARP_SIDE } from './warp.js';

it('the plain one is a warp, small, and every point sees itself', () => {
  expect(isWarp(PLAIN_WARP)).toBe(true);
  expect(PLAIN_WARP.length).toBeLessThan(3000);
  const points = unpackPoints(PLAIN_WARP);
  expect(points[0]).toEqual({ x: 0, y: 0 });
  expect(points.at(-1)).toEqual({ x: 1, y: 1 });
  expect(points[WARP_SIDE + 2]!.x).toBeCloseTo(2 / (WARP_SIDE - 1), 3);
  expect(points[WARP_SIDE + 2]!.y).toBeCloseTo(1 / (WARP_SIDE - 1), 3);
  // Again and again it stays the same.
  expect(packPoints(points)).toBe(PLAIN_WARP);
});

it('nothing of another size, and nothing else', () => {
  for (const bad of ['', PLAIN_WARP.slice(4), `${PLAIN_WARP}AAAA`, `${PLAIN_WARP.slice(1)}!`, 'no-photo', null, 7, [PLAIN_WARP], {}]) expect(isWarp(bad), String(bad).slice(0, 20)).toBe(false);
});
