import type { GameErrorCode, SpyAction } from '@party/shared';
import type { MoveOutcome } from '../../room/outcomes';
import { sendMove, startGame } from '../../room/socket';

export type GameOutcome = MoveOutcome<GameErrorCode>;

const act = (action: SpyAction): Promise<GameOutcome> => sendMove<GameErrorCode>(action);

/** Everything a player can do in a round. New state arrives via 'room:state'. */
export const gameActions = {
  start: (): Promise<GameOutcome> => startGame(),
  ask: (targetId: string) => act({ type: 'ask', targetId }),
  question: (targetId: string, text: string) => act({ type: 'question', targetId, text }),
  answer: (text: string) => act({ type: 'answer', text }),
  vote: (suspectId: string | null) => act({ type: 'vote', suspectId }),
  guess: (guess: string) => act({ type: 'guess', guess }),
  end: () => act({ type: 'end' }),
  toLobby: () => act({ type: 'toLobby' }),
};

export type GameActions = typeof gameActions;
