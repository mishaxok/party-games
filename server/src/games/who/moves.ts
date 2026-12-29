// The moves of the game: what the phone sent becomes one of them, or nothing.

/** The fields are as the phone sent them, anything: the rules (trip.ts) check them. */
export type WhoMove =
  | { type: 'answer'; step: unknown; answer: unknown; joker: unknown }
  | { type: 'draft'; step: unknown; texts: unknown }
  | { type: 'next' | 'swap' | 'same'; step: unknown }
  | { type: 'confirmAdult' | 'toLobby' };

/** Takes only the fields the move has. */
export function parseWhoMove({ type, step, answer, joker, texts }: Record<string, unknown>): WhoMove | null {
  switch (type) {
    case 'answer':
      return { type, step, answer, joker };
    case 'draft':
      return { type, step, texts };
    case 'next':
    case 'swap':
    case 'same':
      return { type, step };
    case 'confirmAdult':
    case 'toLobby':
      return { type };
    default:
      return null;
  }
}
