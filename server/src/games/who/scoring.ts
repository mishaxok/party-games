// Points: every number of the game is here, to be changed after an evening with friends.
// They are shares, so a trip of three and a trip of ten bring about the same sums.
import type { WhoLength } from '@party/shared';

export const POINTS = {
  /** "Who of us…": if everybody else named the same player as you. */
  vote: 1000,
  /** "What will the hero do": for a right guess. */
  guess: 1000,
  /** …and to the hero, if everybody has guessed. */
  hero: 1000,
  /** A battle of two jokes: for all the votes. */
  quip: 1500,
  /** …and this if there were enough of them. */
  knockout: 250,
  /** "Out of context": times the number of the pairs, so that the average stays the same. */
  context: 750,
  /** …but never more. */
  contextMost: 2250,
  /** "Make this face" and "finish the friend": times the number of the photos or drawings, for the same reason. */
  photo: 750,
  photoMost: 2250,
  /** "Whose fact is it": for finding every author. */
  whose: 1500,
  /** …and to the author, if nobody has found them. */
  whoseHidden: 500,
  /** "Truth or nonsense": for the truth. */
  truth: 1000,
  /** …and for a lie, if everybody who could has believed it. */
  lie: 1500,
} as const;

/** "Two truths and a lie", for all of it: finding every lie, and fooling everybody. A longer trip needs a bigger final to matter. */
export const FINAL = {
  short: { found: 2000, fooling: 1000 },
  normal: { found: 3000, fooling: 1500 },
  long: { found: 4500, fooling: 2250 },
} as const satisfies Record<WhoLength, object>;

/** "Pass it on", for each of the three votes: times the number of the drawings, as for a photo, and never more than three times this. */
export const PASS = { short: 450, normal: 700, long: 1050 } as const satisfies Record<WhoLength, number>;
const PASS_MOST = 3;

/** The last stop counts double if there is no final to end with. */
export const LAST_STOP = 2;
export const JOKER = 2;
export const JOKERS = { short: 2, normal: 3, long: 4 } as const satisfies Record<WhoLength, number>;

const ROUND_TO = 50;

/** So many of so many, rounded to 50. Nobody to compare with: nothing. */
export function share(max: number, part: number, whole: number): number {
  return whole > 0 ? Math.round((max * part) / whole / ROUND_TO) * ROUND_TO : 0;
}

/** Player id -> points. */
export type Points = Readonly<Record<string, number>>;

/** For a headline, and half of it for whoever was made fun of. One pair alone has no votes: it brings the average. */
export function contextPoints(count: number, votes: number, pairs: number): { author: number; victim: number } {
  const author = pairs === 1 ? POINTS.context : Math.min(POINTS.contextMost, share(POINTS.context * pairs, count, votes));
  return { author, victim: share(author, 1, 2) };
}

/** For a selfie or a drawing: its share of the votes. */
export const photoPoints = (count: number, votes: number, photos: number): number => Math.min(POINTS.photoMost, share(POINTS.photo * photos, count, votes));

export const passPoints = (length: WhoLength, count: number, votes: number, drawings: number): number =>
  Math.min(PASS[length] * PASS_MOST, share(PASS[length] * drawings, count, votes));

/** What the card brings in the end: `points` are rounded already, only then they are multiplied. */
export function multiply(points: Points, jokers: readonly string[], times: number): Points {
  const factor = (id: string) => times * (jokers.includes(id) ? JOKER : 1);
  return Object.fromEntries(Object.entries(points).map(([id, n]) => [id, n * factor(id)]));
}

export function add(a: Points, b: Points): Points {
  const sum: Record<string, number> = { ...a };
  for (const [id, n] of Object.entries(b)) sum[id] = (sum[id] ?? 0) + n;
  return sum;
}

/** The most points first; equal points share a place, and the next place is skipped: 1, 2, 2, 4. */
export function ranking(players: readonly { id: string; name: string }[], total: Points, gained: Points, isFirst = false) {
  const points = (id: string) => total[id] ?? 0;
  const old = (id: string) => points(id) - (gained[id] ?? 0);
  const placeBy = (count: (id: string) => number, id: string) => 1 + players.filter((other) => count(other.id) > count(id)).length;
  return players
    .map(({ id, name }) => ({
      playerId: id,
      name,
      points: points(id),
      gained: gained[id] ?? 0,
      place: placeBy(points, id),
      before: isFirst ? null : placeBy(old, id),
    }))
    .sort((a, b) => a.place - b.place);
}
