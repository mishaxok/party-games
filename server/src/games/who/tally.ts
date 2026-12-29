// What the players did on the trip, in numbers: the titles at the end are given for it (titles.ts).
// Kept only while the trip lasts; no answers are in it.
import type { WhoTableRow } from '@party/shared';

/** What one card tells about a player (cards/). */
export interface CardFacts {
  /** Votes: how many others there were to agree with, and how many did. */
  others?: number;
  agreed?: number;
  /** How many have named this player, and whether it was the player too. */
  named?: number;
  self?: number;
  /** As the hero: how many guessed, and how many of them were right. */
  guesses?: number;
  guessed?: number;
  /** Votes for this player's jokes, and battles won with all of them. */
  laughs?: number;
  knockouts?: number;
  /** Written by this player: answers and the letters in them. */
  texts?: number;
  letters?: number;
  /** How many have believed this player's lies, and how many truths the player has found. */
  fooled?: number;
  truths?: number;
}

export interface Tally extends Required<CardFacts> {
  /** What jokers have added. */
  jokerPoints: number;
  answers: number;
  /** From the card to the answer that counted, all the answers together. */
  thinkingMs: number;
  /** Answers given instead of another one. */
  changes: number;
}

/** How a player has been answering the card in play. */
export interface Answering {
  /** Only to see if the next one is another; never sent, gone with the card. */
  last: unknown;
  ms: number;
  changes: number;
}

export type Tallies = Readonly<Record<string, Tally>>;
/** Player id -> their place after each stop. */
export type Places = Readonly<Record<string, readonly number[]>>;

export const NO_TALLY: Tally = {
  others: 0, agreed: 0, named: 0, self: 0, guesses: 0, guessed: 0, laughs: 0, knockouts: 0, texts: 0, letters: 0, fooled: 0, truths: 0, jokerPoints: 0, answers: 0, thinkingMs: 0, changes: 0,
};

export function addFacts(tallies: Tallies, facts: Readonly<Record<string, Partial<Tally>>>): Tallies {
  const sum: Record<string, Tally> = { ...tallies };
  for (const [id, more] of Object.entries(facts)) {
    const tally = { ...(sum[id] ?? NO_TALLY) };
    for (const [fact, n] of Object.entries(more)) tally[fact as keyof Tally] += n;
    sum[id] = tally;
  }
  return sum;
}

export function addPlaces(places: Places, table: readonly WhoTableRow[]): Places {
  return { ...places, ...Object.fromEntries(table.map(({ playerId, place }) => [playerId, [...(places[playerId] ?? []), place]])) };
}

/** A joker's tap sends the same answer again: it is neither a change nor a longer thought. */
export function answering(before: Answering | undefined, answer: unknown, ms: number): Answering {
  if (!before) return { last: answer, ms, changes: 0 };
  // Texts are a list: a new one every time, even with the same in it.
  const isSame = JSON.stringify(before.last) === JSON.stringify(answer);
  return isSame ? before : { last: answer, ms, changes: before.changes + 1 };
}
