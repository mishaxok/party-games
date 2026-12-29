// A title for everybody at the end of the trip. Pure.
import type { WhoTitle } from '@party/shared';
import { NO_TALLY, type Places, type Tallies, type Tally } from './tally.js';

/** What is known about a player when the trip is over. */
export interface Deeds extends Tally {
  id: string;
  /** Places after each stop, the final one last. */
  places: readonly number[];
  jokersLeft: number;
}

export interface TripFacts {
  cardsPlayed: number;
  anonymous: boolean;
}

/** The more the better; null: this player can't have the title. */
type Merit = (deeds: Deeds, trip: TripFacts) => number | null;

const some = (n: number) => (n > 0 ? n : null);
const agreement = ({ others, agreed }: Deeds) => (others > 0 ? agreed / others : null);
const openness = ({ guesses, guessed }: Deeds) => (guesses > 0 ? guessed / guesses : null);
/** One quick answer is no lightning: at least half of the cards. */
const thinking = ({ answers, thinkingMs }: Deeds, { cardsPlayed }: TripFacts) =>
  answers > 0 && answers * 2 >= cardsPlayed ? thinkingMs / answers : null;
const moves = (places: readonly number[]) => places.filter((place, i) => i > 0 && place !== places[i - 1]).length;
const wordiness = ({ texts, letters }: Deeds) => (texts > 0 ? letters / texts : null);
const minus = (n: number | null) => (n === null ? null : -n);

const MAIN: readonly [WhoTitle, Merit][] = [
  ['telepath', (deeds) => some(agreement(deeds) ?? 0)],
  ['ownOpinion', (deeds) => minus(agreement(deeds))],
  ['star', ({ named }) => some(named)],
  ['greyCardinal', ({ named, others }) => (others > 0 ? -named : null)],
  // A hero is an open book or a dark horse, whatever the other heroes are.
  ['openBook', (deeds) => ((openness(deeds) ?? 0) >= 0.5 ? openness(deeds) : null)],
  ['darkHorse', (deeds) => ((openness(deeds) ?? 1) < 0.5 ? minus(openness(deeds)) : null)],
  ['soul', ({ laughs }) => some(laughs)],
  ['liar', ({ fooled }) => some(fooled)],
  ['lieDetector', ({ truths }) => some(truths)],
  ['allIn', ({ jokerPoints }) => some(jokerPoints)],
  ['lightning', (deeds, trip) => minus(thinking(deeds, trip))],
];

/** Only for those the main ones were not enough for. */
const SPARE: readonly [WhoTitle, Merit][] = [
  ['philosopher', thinking],
  ['comeback', ({ places }) => some(Math.max(0, ...places) - (places.at(-1) ?? 0))],
  ['steady', ({ places }) => (places.length > 1 && moves(places) * 2 < places.length - 1 ? -moves(places) : null)],
  ['secondThought', ({ changes }) => some(changes)],
  // The votes were promised to stay secret.
  ['selfCritic', ({ self }, { anonymous }) => (anonymous ? null : some(self))],
  ['knockout', ({ knockouts }) => some(knockouts)],
  ['brevity', (deeds) => minus(wordiness(deeds))],
  ['novelist', (deeds) => wordiness(deeds)],
  ['thrifty', ({ jokersLeft }) => some(jokersLeft)],
];

interface Claim {
  title: WhoTitle;
  id: string;
  /** How far ahead of the next one, 0–1. */
  lead: number;
}

/**
 * Who has the best claim to the title among `free`. It has to be true of them in the eyes of the
 * whole table: they are in its better half; `onlyBest`: nobody is better.
 */
function claimTo(title: WhoTitle, merit: Merit, all: readonly Deeds[], free: ReadonlySet<string>, trip: TripFacts, onlyBest: boolean): Claim | null {
  const merits = all.flatMap((deeds) => {
    const value = merit(deeds, trip);
    return value === null ? [] : [{ id: deeds.id, value }];
  });
  const asGood = (value: number) => merits.filter((other) => other.value >= value).length;
  const better = (value: number) => merits.filter((other) => other.value > value).length;
  const [best] = merits
    .filter(({ id, value }) => free.has(id) && asGood(value) * 2 <= all.length && (!onlyBest || better(value) === 0))
    .sort((a, b) => b.value - a.value);
  if (!best) return null;
  const others = merits.filter(({ id }) => id !== best.id).map(({ value }) => value);
  if (others.length === 0) return { title, id: best.id, lead: 1 };
  // Those who can't have it are at zero: without them 9 votes against 8 would look like a rout.
  const least = Math.min(best.value, ...others, ...(merits.length < all.length ? [0] : []));
  const spread = Math.max(best.value, ...others) - least;
  return { title, id: best.id, lead: spread === 0 ? 0 : Math.max(0, best.value - Math.max(...others)) / spread };
}

/**
 * Player id -> title. The clearest winners choose first; then the titles nobody has taken go to the
 * next ones they are true of. One title, one player; only "company" may be several players'.
 */
export function giveTitles(all: readonly Deeds[], trip: TripFacts): Record<string, WhoTitle> {
  const given: Record<string, WhoTitle> = {};
  const free = new Set(all.map(({ id }) => id));
  const rounds: [typeof MAIN, boolean][] = [[MAIN, true], [SPARE, true], [MAIN, false], [SPARE, false]];
  for (const [titles, onlyBest] of rounds) {
    for (;;) {
      const taken = Object.values(given);
      const [first] = titles
        .filter(([title]) => !taken.includes(title))
        .flatMap(([title, merit]) => claimTo(title, merit, all, free, trip, onlyBest) ?? [])
        .sort((a, b) => b.lead - a.lead);
      if (!first) break;
      given[first.id] = first.title;
      free.delete(first.id);
    }
  }
  for (const id of free) given[id] = 'company';
  return given;
}

export function deedsOf(ids: readonly string[], tallies: Tallies, places: Places, jokersLeft: (id: string) => number): Deeds[] {
  return ids.map((id) => ({ ...(tallies[id] ?? NO_TALLY), id, places: places[id] ?? [], jokersLeft: jokersLeft(id) }));
}
