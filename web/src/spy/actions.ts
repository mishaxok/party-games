import type { GameActionResult, SpyAction } from '@party/shared';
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

const act = (action: SpyAction) => call(() => socket.timeout(TIMEOUT_MS).emitWithAck('game:action', action));

/** Everything a player can do in a round. New state arrives via 'room:state'. */
export const gameActions = {
  start: () => call(() => socket.timeout(TIMEOUT_MS).emitWithAck('game:start')),
  ask: (targetId: string) => act({ type: 'ask', targetId }),
  question: (targetId: string, text: string) => act({ type: 'question', targetId, text }),
  answer: (text: string) => act({ type: 'answer', text }),
  vote: (suspectId: string | null) => act({ type: 'vote', suspectId }),
  guess: (guess: string) => act({ type: 'guess', guess }),
  end: () => act({ type: 'end' }),
  toLobby: () => act({ type: 'toLobby' }),
};

export type GameActions = typeof gameActions;
