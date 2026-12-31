// Turns a finished trip into the record that goes to a company's statistics. Pure: the database part
// is stats/whoStore.ts.
import type { WhoProgram, WhoTitle } from '@party/shared';
import type { Moment } from '../../core/game.js';
import { tripOf, type WhoSlot } from './state.js';

/** Names and numbers only: no questions, no answers. */
export interface TripRecord {
  companyCode: string;
  program: WhoProgram;
  early: boolean;
  cards: number;
  endedAt: string;
  /** Everyone at the end; no title if the trip was cut short (after two cards it is pure luck) or gives none. */
  players: { name: string; title: WhoTitle | null }[];
  /** How many times one has guessed about another, and how many of them right. Those who left are here too. */
  guesses: { guesserName: string; aboutName: string; guesses: number; guessed: number }[];
}

/** The record to save if `before` → `after` is a company's trip coming to its results; null for everything else. */
export function tripRecord(before: Moment<WhoSlot>, after: Moment<WhoSlot>, endedAt: number): TripRecord | null {
  const trip = tripOf(before.game);
  const { state } = after.game;
  if (!trip || !after.company || state?.phase !== 'results' || state.finished.cards === 0) return null;
  const { program, early, cards, titles } = state.finished;
  return {
    companyCode: after.code,
    program,
    early,
    cards,
    endedAt: new Date(endedAt).toISOString(),
    players: after.players.map(({ id, name }) => ({ name, title: early ? null : (titles[id] ?? null) })),
    guesses: trip.knowing.map(({ guesserId, aboutId, guesses, guessed }) => ({
      guesserName: trip.names[guesserId]!,
      aboutName: trip.names[aboutId]!,
      guesses,
      guessed,
    })),
  };
}
