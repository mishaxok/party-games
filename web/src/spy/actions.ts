import type { GameActionResult } from '@party/shared';
import type { GameOutcome } from './errors';
import { socket } from './socket';

const TIMEOUT_MS = 5000;

/** The server's answer, or NO_RESPONSE if it never came. */
async function call(send: () => Promise<GameActionResult>): Promise<GameOutcome> {
  try {
    return await send();
  } catch {
    return { ok: false, error: 'NO_RESPONSE' };
  }
}

/** Everything a player can do in a round. New state arrives via 'room:state'. */
export const gameActions = {
  start: () => call(() => socket.timeout(TIMEOUT_MS).emitWithAck('game:start')),
  ask: (targetId: string) => call(() => socket.timeout(TIMEOUT_MS).emitWithAck('game:ask', { targetId })),
  question: (targetId: string, text: string) =>
    call(() => socket.timeout(TIMEOUT_MS).emitWithAck('game:question', { targetId, text })),
  answer: (text: string) => call(() => socket.timeout(TIMEOUT_MS).emitWithAck('game:answer', { text })),
  vote: (suspectId: string | null) =>
    call(() => socket.timeout(TIMEOUT_MS).emitWithAck('game:vote', { suspectId })),
  guess: (guess: string) => call(() => socket.timeout(TIMEOUT_MS).emitWithAck('game:guess', { guess })),
  end: () => call(() => socket.timeout(TIMEOUT_MS).emitWithAck('game:end')),
  toLobby: () => call(() => socket.timeout(TIMEOUT_MS).emitWithAck('game:toLobby')),
};

export type GameActions = typeof gameActions;
