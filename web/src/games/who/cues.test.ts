import { describe, expect, it, vi } from 'vitest';
import type { WhoRoomView, WhoStepKind } from '@party/shared';
import { lastSecondsCue, tripCue, type PublicTrip } from './cues';
import { whoScreens } from './screens';

vi.mock('../../room/socket', () => ({})); // the real one connects as soon as it is imported

const lobby: PublicTrip = { code: 'ABCD', phase: 'lobby', step: null };
const results: PublicTrip = { ...lobby, phase: 'results' };
const on = (kind: WhoStepKind, id = '1-1'): PublicTrip => ({ code: 'ABCD', phase: 'playing', step: { id, kind } });

describe('the sounds of a trip', () => {
  it('the start, a question, the answers, the results; an intro and a table are silent', () => {
    const steps = [lobby, on('intro', '1'), on('choice', '2'), on('choice', '2'), on('reveal', '3'), on('choice', '4'), on('table', '5'), on('intro', '6'), results, on('intro', '7')];
    expect(steps.slice(1).map((now, i) => tripCue(steps[i]!, now))).toEqual([
      'start', 'question', null, 'reveal', 'question', null, null, 'results', 'start',
    ]);
  });
  it('silence on coming in, in another room, on the way out', () => {
    expect(tripCue(null, on('choice'))).toBeNull();
    expect(tripCue({ ...lobby, code: 'WXYZ' }, on('choice'))).toBeNull();
    expect(tripCue(on('choice'), null)).toBeNull();
    expect(tripCue(results, lobby)).toBeNull();
  });
  it('the last five seconds: each once', () => {
    let left = 7_000;
    let ticks = 0;
    for (; left > -1000; left -= 250) if (lastSecondsCue(left, left - 250)) ticks++;
    expect(ticks).toBe(5);
    expect(lastSecondsCue(20_000, 3_000)).toBe('tick'); // slept a little: one, not all of them
    expect(lastSecondsCue(3_000, -10)).toBeNull();
  });
});

describe("a sound never gives away another's answer", () => {
  /** The room as the server sends it to one phone in the middle of a question. */
  const seenBy = (mine: string | null, count: number, joker: boolean) =>
    ({
      code: 'ABCD', phase: 'playing', players: [], company: null,
      game: { trip: { step: { id: '1-2', kind: 'choice' }, card: { type: 'vote', mine, answered: { count, total: 4 }, joker: { left: 1, mine: joker } } } },
    }) as unknown as WhoRoomView;

  it('nothing sounds when somebody answers, changes the answer or takes a joker, on no phone', () => {
    const moments = [seenBy(null, 0, false), seenBy('p1', 1, false), seenBy('p2', 1, true), seenBy('p2', 3, true)];
    for (const [i, now] of moments.entries()) {
      for (const playerId of ['p1', 'p2']) expect(whoScreens.cue(moments[i - 1] ?? moments[0]!, now, playerId)).toBeNull();
    }
  });
  it('the reveal sounds the same whoever listens and whatever they answered', () => {
    const reveal = (mine: string | null) => ({ ...seenBy(mine, 4, false), game: { trip: { step: { id: '1-3', kind: 'reveal' }, card: { mine } } } }) as unknown as WhoRoomView;
    const heard = [null, 'p1', 'p2'].map((mine) => whoScreens.cue(seenBy(mine, 3, false), reveal(mine), mine ?? 'p3'));
    expect(new Set(heard)).toEqual(new Set(['reveal']));
  });
});
