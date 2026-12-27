// When the game makes a sound or a buzz. The rule: a sound never gives the spy away. So these functions
// don't get the player's card at all (the types see to it), only what everyone in the room knows.
import type { RoomView } from '@party/shared';

export type Cue =
  /** A new round: the same for everyone. */
  | 'start'
  /** You are the one to ask or to answer now (everybody sees whose turn it is). */
  | 'turn'
  | 'minuteLeft'
  | 'timeUp'
  /** One of the last seconds to answer. */
  | 'tick'
  /** A question to everybody. */
  | 'question'
  /** The answers are shown. */
  | 'reveal'
  /** The round is over: the same for those who won and those who lost. */
  | 'results';

/** The public part of the room a cue may depend on. */
export interface PublicRoom {
  code: string;
  phase: RoomView['phase'];
  roundNumber: number;
  round: Pick<NonNullable<RoomView['round']>, 'askerId' | 'waitingForId'> | null;
}

/** Whose move it is: online, whoever has to answer; otherwise whoever asks. */
const mover = (room: PublicRoom) => room.round && (room.round.waitingForId ?? room.round.askerId);

/** What a phone says when the room changes from `before` to `now`. */
export function roomCue(before: PublicRoom | null, now: PublicRoom | null, playerId: string): Cue | null {
  // Just came in, or came back after a reload: nothing has happened.
  if (!before || !now || before.code !== now.code) return null;
  if (now.phase === 'playing' && (before.phase !== 'playing' || before.roundNumber !== now.roundNumber)) return 'start';
  if (now.phase === 'results' && before.phase === 'playing') return 'results';
  if (now.phase === 'playing' && mover(now) === playerId && mover(before) !== playerId) return 'turn';
  return null;
}

const MINUTE_MS = 60_000;
/** The phone slept through the moment: "a minute left" would no longer be true. */
const LATE_MS = 5_000;

/** What the timer says as the time left goes from `before` to `now` (ms). */
export function timerCue(before: number, now: number): Cue | null {
  if (before > 0 && now <= 0) return 'timeUp';
  if (before > MINUTE_MS && now <= MINUTE_MS && now > MINUTE_MS - LATE_MS) return 'minuteLeft';
  return null;
}
