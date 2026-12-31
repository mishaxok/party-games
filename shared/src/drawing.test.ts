import { describe, expect, it } from 'vitest';
import { countPoints, isPackedPoints, packPoints, unpackPoints } from './drawing.js';

describe('packed points', () => {
  it('come back where they were, closer than a pixel of a phone', () => {
    const points = Array.from({ length: 500 }, (_, i) => ({ x: i / 499, y: ((i * 7919) % 500) / 499 }));
    const packed = packPoints(points);
    expect(isPackedPoints(packed)).toBe(true);
    expect(countPoints(packed)).toBe(500);
    for (const [i, { x, y }] of unpackPoints(packed).entries()) {
      expect(Math.abs(x - points[i]!.x)).toBeLessThan(1 / 4000);
      expect(Math.abs(y - points[i]!.y)).toBeLessThan(1 / 4000);
    }
    // Again and again it stays the same: a reload in the middle doesn't move the lines.
    expect(packPoints(unpackPoints(packed))).toBe(packed);
  });

  it('a finger outside of the picture is at its edge', () => {
    expect(unpackPoints(packPoints([{ x: -3, y: 1.2 }]))).toEqual([{ x: 0, y: 1 }]);
  });

  it('are nothing else', () => {
    for (const bad of ['', 'AAA', 'AAAAA', 'AA A', 'AAAA\n', 'ЖЖЖЖ', '💥💥', null, 1234, ['AAAA'], {}]) expect(isPackedPoints(bad), JSON.stringify(bad)).toBe(false);
  });
});
