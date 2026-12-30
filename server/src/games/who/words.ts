// "In other people's words": the answers of the warm-up are cut into words and dealt to the others,
// and an answer is put together from what was dealt. A phone sends only the numbers of the words, so
// nobody can add their own. Pure; the steps are the card's (cards/remix.ts).
import type { WhoWordEntry } from '@party/shared';
import { shuffle } from '../../random.js';
import { DEALT_WORDS } from './content.js';
import { normalizeForCompare, normalizeForDisplay } from './text.js';

/** An answer is a phrase, not a story. */
export const MAX_PICKED = 12;
/** Longer than any word people say: letters without a space, which would not fit on a button. */
const MAX_WORD_LENGTH = 24;

/** The words of a text, without the marks around them and the ones in `common`. */
export function wordsOf(text: string, common: readonly string[]): string[] {
  const known = new Set(common.map(normalizeForCompare));
  return normalizeForDisplay(text)
    .split(/\s+/)
    .map((word) => word.replace(/^\p{P}+|\p{P}+$/gu, ''))
    .filter((word) => word !== '' && word.length <= MAX_WORD_LENGTH && !known.has(normalizeForCompare(word)));
}

/**
 * Player id -> DEALT_WORDS words: of the others while there are any, then spare ones. Nobody gets a
 * word they have written themselves, or the same word twice.
 */
export function dealWords(
  written: Readonly<Record<string, string>>,
  playerIds: readonly string[],
  { common, spare }: { common: readonly string[]; spare: readonly string[] },
  random: () => number,
): Record<string, string[]> {
  const pool = Object.values(written).flatMap((text) => wordsOf(text, common));
  /** What each may not get (any more). */
  const taken = new Map(playerIds.map((id) => [id, new Set(wordsOf(written[id] ?? '', common).map(normalizeForCompare))]));
  const hands = new Map(playerIds.map((id): [string, string[]] => [id, []]));
  const give = (id: string, word: string) => {
    hands.get(id)!.push(word);
    taken.get(id)!.add(normalizeForCompare(word));
  };
  const mayHave = (id: string, word: string) => hands.get(id)!.length < DEALT_WORDS && !taken.get(id)!.has(normalizeForCompare(word));

  for (const word of shuffle(pool, random)) {
    // Whoever has the fewest, by chance among equals: the words are shared out evenly.
    const [next] = shuffle(playerIds, random).filter((id) => mayHave(id, word)).sort((a, b) => hands.get(a)!.length - hands.get(b)!.length);
    if (next !== undefined) give(next, word);
  }
  for (const id of playerIds) {
    for (const word of shuffle(spare, random)) if (mayHave(id, word)) give(id, word);
  }
  // Mixed: which words are spare is nobody's business.
  return Object.fromEntries([...hands].map(([id, words]) => [id, shuffle(words, random)]));
}

interface Hand {
  dealt: readonly string[];
  sent: readonly number[] | null;
  /** Newer than `sent`; null: nothing has been changed since. */
  draft: readonly number[] | null;
}

/** The step where answers are put together. Secret: a player may see only their own hand (`wordEntryOf`). */
export interface Building {
  common: readonly string[];
  hands: Readonly<Record<string, Hand>>;
}

export const newBuilding = (dealt: Readonly<Record<string, readonly string[]>>, common: readonly string[]): Building => ({
  common,
  hands: Object.fromEntries(Object.entries(dealt).map(([id, words]) => [id, { dealt: words, sent: null, draft: null }])),
});

const handOf = ({ hands }: Building, playerId: string | null): Hand | null => (playerId !== null && Object.hasOwn(hands, playerId) ? hands[playerId]! : null);

export const buildersOf = ({ hands }: Building): string[] => Object.keys(hands);

export function isBuilt(building: Building, playerId: string): boolean {
  const hand = handOf(building, playerId);
  return hand !== null && hand.sent !== null && hand.draft === null;
}

/** `numbers` is as the phone sent it: anything. A dealt word may be taken once, a common one again and again. */
function pickedFrom({ dealt }: Hand, common: readonly string[], numbers: unknown): number[] | null {
  if (!Array.isArray(numbers) || numbers.length > MAX_PICKED) return null;
  const isWord = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < dealt.length + common.length;
  if (!numbers.every(isWord)) return null;
  const once = numbers.filter((n) => n < dealt.length);
  return new Set(once).size === once.length ? [...numbers] : null;
}

/** `isSent`: "ready", there must be something in it; else it is what has been put together so far. null: it can't be that. */
export function build(building: Building, playerId: string, numbers: unknown, isSent: boolean): Building | null {
  const hand = handOf(building, playerId);
  const picked = hand && pickedFrom(hand, building.common, numbers);
  if (!hand || !picked || (isSent && picked.length === 0)) return null;
  const changed: Hand = isSent ? { ...hand, sent: picked, draft: null } : { ...hand, draft: picked };
  return { ...building, hands: { ...building.hands, [playerId]: changed } };
}

/** The time is over: player id -> their answer. A draft counts, unless it is empty and something was sent before. */
export function builtTexts({ common, hands }: Building): Record<string, string> {
  return Object.fromEntries(
    Object.entries(hands).map(([id, { dealt, sent, draft }]) => {
      const picked = draft?.length ? draft : (sent ?? []);
      const text = picked.map((n) => dealt[n] ?? common[n - dealt.length]!).join(' ');
      return [id, text.charAt(0).toUpperCase() + text.slice(1)];
    }),
  );
}

export const withoutBuilder = (building: Building, playerId: string): Building => ({
  ...building,
  hands: Object.fromEntries(Object.entries(building.hands).filter(([id]) => id !== playerId)),
});

/** For this player's own phone; null: they are not in it. */
export function wordEntryOf(building: Building, playerId: string | null): WhoWordEntry | null {
  const hand = handOf(building, playerId);
  if (!hand) return null;
  const { dealt, sent, draft } = hand;
  return { dealt: [...dealt], common: [...building.common], picked: [...(draft ?? sent ?? [])], ready: isBuilt(building, playerId!), most: MAX_PICKED };
}
