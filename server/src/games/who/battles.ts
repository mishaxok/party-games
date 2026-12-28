// Battles of jokes: who is against whom, who votes, who wins. Pure; the steps are the card's
// (cards/quip.ts). A battle never says who wrote what before its votes are over.
import { POINTS, share, type Points } from './scoring.js';
import { shuffle } from '../../random.js';
import { isSameText } from './text.js';

/** What a few players write about in secret from one another. */
export interface Task {
  text: string;
  /** In random order, and so are their jokes: the order tells nothing. */
  authors: readonly string[];
}

export interface Joke {
  authorId: string;
  text: string;
  /** Somebody in the battle has written the same: neither gets anything. */
  same: boolean;
}

export interface Battle {
  text: string;
  jokes: readonly Joke[];
}

/** Everybody in twos, the last three together if the number is odd. */
export function pairUp(playerIds: readonly string[], random: () => number): string[][] {
  const ids = shuffle(playerIds, random);
  const groups = Array.from({ length: Math.max(1, Math.floor(ids.length / 2)) }, (_, i) => ids.slice(i * 2, i * 2 + 2));
  if (ids.length > 2 && ids.length % 2 === 1) groups.at(-1)!.push(ids.at(-1)!);
  return groups;
}

/** Everybody twice, each time against somebody else; three players are all together, twice. */
export function inCircle(playerIds: readonly string[], random: () => number): string[][] {
  const ids = shuffle(playerIds, random);
  if (ids.length <= 3) return [ids, shuffle(ids, random)];
  const pairs = ids.map((id, i) => shuffle([id, ids[(i + 1) % ids.length]!], random));
  // In order, the first battle would tell who is in the second one.
  return shuffle(pairs, random);
}

/** null: nobody has written anything. */
export function battleOf({ text, authors }: Task, written: Readonly<Record<string, string>>): Battle | null {
  const all = authors.flatMap((id) => (written[id] ? [{ authorId: id, text: written[id] }] : []));
  if (all.length === 0) return null;
  const jokes = all.map((joke) => ({ ...joke, same: all.some((other) => other !== joke && isSameText(other.text, joke.text)) }));
  return { text, jokes };
}

/** Is there anything to choose from? */
export const needsVotes = ({ jokes }: Battle) => jokes.filter(({ same }) => !same).length > 1;

/** Those without a joke here; if that is nobody (three players), the authors, and not for themselves. */
export function votersOf({ jokes }: Battle, playerIds: readonly string[]): string[] {
  const others = playerIds.filter((id) => !jokes.some(({ authorId }) => authorId === id));
  return others.length > 0 ? others : [...playerIds];
}

/** Only where there are votes (`needsVotes`): the same jokes are never among them. */
export function mayVoteFor({ jokes }: Battle, playerId: string, option: unknown): option is number {
  const joke = typeof option === 'number' ? jokes[option] : undefined;
  return joke !== undefined && joke.authorId !== playerId;
}

/** Voter id -> the number of the joke. */
export type Votes = Readonly<Record<string, number>>;

export const countVotes = ({ jokes }: Battle, votes: Votes): number[] =>
  jokes.map((_, i) => Object.values(votes).filter((option) => option === i).length);

/** A knockout of one voter would be no knockout. */
const KNOCKOUT_VOTES = 3;

/** The number of the joke that has got every vote; null: there is none. */
export function knockoutOf(battle: Battle, votes: Votes): number | null {
  const counts = countVotes(battle, votes);
  const total = Object.keys(votes).length;
  const winner = counts.indexOf(total);
  return total >= KNOCKOUT_VOTES && winner !== -1 ? winner : null;
}

export function isTie(battle: Battle, votes: Votes): boolean {
  const [first, second] = countVotes(battle, votes).sort((a, b) => b - a);
  return first !== undefined && first > 0 && first === second;
}

export function battlePoints(battle: Battle, votes: Votes): Points {
  const { jokes } = battle;
  const inPlay = jokes.filter(({ same }) => !same).length;
  const counts = countVotes(battle, votes);
  const total = Object.keys(votes).length;
  const knockout = knockoutOf(battle, votes);
  return Object.fromEntries(
    jokes.map(({ authorId, same }, i) => {
      if (same) return [authorId, 0];
      // Nobody to beat: what a battle brings on average.
      if (inPlay === 1) return [authorId, POINTS.quip / 2];
      // With three jokes the votes are split in three: the average has to stay the same.
      return [authorId, share((POINTS.quip * inPlay) / 2, counts[i]!, total) + (knockout === i ? POINTS.knockout : 0)];
    }),
  );
}
