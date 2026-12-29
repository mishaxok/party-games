// The moves of "Spy": what the phone sent becomes one of them, or nothing.

/** The fields are as the phone sent them, anything: the rules (game.ts) check them. */
export type SpyMove =
  | { type: 'ask'; targetId: unknown }
  | { type: 'asked' }
  | { type: 'unask' }
  | { type: 'question'; targetId: unknown; text: unknown }
  | { type: 'answer'; text: unknown }
  | { type: 'vote'; suspectId: unknown }
  | { type: 'guess'; guess: unknown }
  | { type: 'end' }
  | { type: 'toLobby' };

/** Takes only the fields the move has. */
export function parseSpyMove({ type, targetId, text, suspectId, guess }: Record<string, unknown>): SpyMove | null {
  switch (type) {
    case 'ask':
      return { type, targetId };
    case 'question':
      return { type, targetId, text };
    case 'answer':
      return { type, text };
    case 'vote':
      return { type, suspectId };
    case 'guess':
      return { type, guess };
    case 'asked':
    case 'unask':
    case 'end':
    case 'toLobby':
      return { type };
    default:
      return null;
  }
}
