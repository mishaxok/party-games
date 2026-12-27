// When a trip makes a sound. The phones lie on one table, so everybody hears each of them: a sound has
// to be the same on all the phones at the same moment. These functions get only what everybody knows,
// never an answer, whether there is one, or whose phone it is.
import type { RoomPhase, WhoStep } from '@party/shared';
import type { Cue } from '../../sound/cues';

export interface PublicTrip {
  code: string;
  phase: RoomPhase;
  step: Pick<WhoStep, 'id' | 'kind'> | null;
}

/** What a phone says when the trip goes from `before` to `now`. */
export function tripCue(before: PublicTrip | null, now: PublicTrip | null): Cue | null {
  // Just came in, or came back after a reload: nothing has happened.
  if (!before || !now || before.code !== now.code) return null;
  if (now.phase === 'playing' && before.phase !== 'playing') return 'start';
  if (now.phase === 'results' && before.phase === 'playing') return 'results';
  if (!now.step || now.step.id === before.step?.id) return null;
  if (now.step.kind === 'choice') return 'question';
  return now.step.kind === 'reveal' ? 'reveal' : null;
}

/** So many last seconds are heard. */
const LAST_SECONDS = 5;

/**
 * As the time left goes from `before` to `now` (ms): once for each of the last seconds. On the phones
 * of those who have answered too: silence would tell who has not.
 */
export function lastSecondsCue(before: number, now: number): Cue | null {
  const [was, is] = [Math.ceil(before / 1000), Math.ceil(now / 1000)];
  return is < was && is > 0 && is <= LAST_SECONDS ? 'tick' : null;
}
