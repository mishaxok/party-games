// The events of "Spy" on the wire, and what move each of them is. The rest is core/socket.ts.
import type { SpyClientToServerEvents } from '@party/shared';
import type { SpyMove } from './definition.js';

type SpyEvent = Extract<keyof SpyClientToServerEvents, `game:${string}`>;

// Online mode: the texts of questions and answers stay in the room's memory, never logged, never stored.
export const spyMoves: Record<Exclude<SpyEvent, 'game:start'>, (payload: Record<string, unknown>) => SpyMove> = {
  'game:ask': ({ targetId }) => ({ type: 'ask', targetId }),
  'game:question': ({ targetId, text }) => ({ type: 'question', targetId, text }),
  'game:answer': ({ text }) => ({ type: 'answer', text }),
  'game:vote': ({ suspectId }) => ({ type: 'vote', suspectId }),
  'game:guess': ({ guess }) => ({ type: 'guess', guess }),
  'game:end': () => ({ type: 'end' }),
  'game:toLobby': () => ({ type: 'toLobby' }),
};
