// The moves of the game: what the phone sent becomes one of them, or nothing.

/** The fields are as the phone sent them, anything: the rules (trip.ts) check them. */
export type WhoMove =
  | { type: 'answer'; step: unknown; answer: unknown; joker: unknown }
  | { type: 'next' | 'swap'; step: unknown }
  | { type: 'confirmAdult' | 'toLobby' };

/** Takes only the fields the move has. */
export function parseWhoMove({ type, step, answer, joker }: Record<string, unknown>): WhoMove | null {
  switch (type) {
    case 'answer':
      return { type, step, answer, joker };
    case 'next':
    case 'swap':
      return { type, step };
    case 'confirmAdult':
    case 'toLobby':
      return { type };
    default:
      return null;
  }
}
