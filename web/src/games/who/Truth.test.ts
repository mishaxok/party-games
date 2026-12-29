import { describe, expect, it } from 'vitest';
import { revealOrder, revealSeconds, TURN_SECONDS } from './Truth';

describe('the reveal of a strange fact', () => {
  it('the lies somebody has believed, the best last; then the truth; the rest apart', () => {
    expect(revealOrder({ truth: 1, counts: [3, 0, 1, 0, 2], authors: [], source: '', choices: null })).toEqual({ shown: [2, 4, 0, 1], ignored: [3] });
  });
  it('the narrator waits for the truth', () => {
    const outcome = { truth: 1, counts: [3, 0, 1, 0, 2], authors: [], source: '', choices: null };
    expect(revealSeconds(outcome)).toBeGreaterThan((revealOrder(outcome).shown.indexOf(1)) * TURN_SECONDS);
  });
});
