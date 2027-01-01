// The script that measures the points (npm run who:sim) plays whole trips of any size.
import { describe, expect, it } from 'vitest';
import { WHO_FINALS, WHO_LENGTHS } from '@party/shared';
import { playTrip } from './balance.fixture.js';

describe('a trip by chance', () => {
  it.each(WHO_FINALS.flatMap((final) => WHO_LENGTHS.map((length) => [final, length] as const)))('%s, %s: is played to the end, and the final is a part of its points', (finalCard, length) => {
    for (const players of [3, 10]) {
      const { total, final } = playTrip(players, length, 0.5, 1, finalCard);
      expect(final).toBeGreaterThan(0);
      expect(final).toBeLessThan(total / 2);
      expect(playTrip(players, length, 0.5, 1, finalCard)).toEqual(playTrip(players, length, 0.5, 1, finalCard));
    }
  });
});
