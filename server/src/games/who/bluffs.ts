// Lies about the world and about the hero: what everybody chooses the truth from, who has fooled whom. Pure; the steps
// are the card's (cards/truthWorld.ts, cards/truthHero.ts). Nothing here says which option is the truth before the end.
import type { Happening } from './narrator.js';
import { add, POINTS, share, type Points } from './scoring.js';
import { isSameAnswer, normalizeForDisplay } from './text.js';

export interface Option {
  text: string;
  isTrue: boolean;
  /** Who has written it: several, if they have written the same. Nobody: the truth, or a lie of the game's own. */
  authors: readonly string[];
}

/** Voter id -> the number of the option. */
export type Choices = Readonly<Record<string, number>>;

/** One's own lie is no choice, so everybody has at least four with this many. */
export const ENOUGH_OPTIONS = 5;

/** What a fact is made of, as it is dealt. */
export interface Fact {
  truth: string;
  /** Other ways to write the truth. */
  accept: readonly string[];
  /** Lies of the game's own, in random order. */
  decoys: readonly string[];
}

export const isTruth = ({ truth, accept }: Pick<Fact, 'truth' | 'accept'>, text: string): boolean => [truth, ...accept].some((right) => isSameAnswer(right, text));

/**
 * `written`: player id -> their lie. `places`: a random order, one number for every option there
 * may be (`optionsAtMost`), so that the place tells neither the author nor who was the first.
 */
export function optionsOf(fact: Fact, playerIds: readonly string[], written: Readonly<Record<string, string>>, places: readonly number[]): Option[] {
  const lies: { text: string; authors: string[]; place: number }[] = [];
  for (const [i, id] of playerIds.entries()) {
    const text = written[id];
    // Whoever has left the truth in their draft has not lied.
    if (!text || isTruth(fact, text)) continue;
    const same = lies.find((lie) => isSameAnswer(lie.text, text));
    if (same) same.authors.push(id);
    else lies.push({ text, authors: [id], place: places[i]! });
  }
  const first = playerIds.length;
  const decoys = fact.decoys
    .map((text, i) => ({ text, authors: [], place: places[first + 1 + i]! }))
    .filter(({ text }) => !lies.some((lie) => isSameAnswer(lie.text, text)))
    .slice(0, Math.max(0, ENOUGH_OPTIONS - 1 - lies.length));
  return [{ text: fact.truth, authors: [], place: places[first]!, isTrue: true }, ...lies, ...decoys]
    .sort((a, b) => a.place - b.place)
    .map(({ text, authors, ...rest }) => ({ text: normalizeForDisplay(text), authors, isTrue: 'isTrue' in rest }));
}

export const optionsAtMost = (players: number, { decoys }: Pick<Fact, 'decoys'>) => players + 1 + decoys.length;

export function mayChoose(options: readonly Option[], playerId: string, choice: unknown): choice is number {
  const option = typeof choice === 'number' ? options[choice] : undefined;
  return option !== undefined && !option.authors.includes(playerId);
}

export const countChoices = (options: readonly Option[], choices: Choices): number[] =>
  options.map((_, i) => Object.values(choices).filter((choice) => choice === i).length);

export const truthOf = (options: readonly Option[]): number => options.findIndex(({ isTrue }) => isTrue);

/** Who has believed what, to be shown; names are taken away in view.ts if the votes are anonymous. */
export const chosenOf = (options: readonly Option[], choices: Choices) => ({ counts: countChoices(options, choices), choices: { ...choices } });

/** How many have answered and could have believed this lie. */
const believers = ({ authors }: Option, choices: Choices) => Object.keys(choices).filter((id) => !authors.includes(id)).length;

export function bluffPoints(options: readonly Option[], choices: Choices): Points {
  const counts = countChoices(options, choices);
  let points: Points = Object.fromEntries(Object.entries(choices).map(([id, choice]) => [id, options[choice]!.isTrue ? POINTS.truth : 0]));
  for (const [i, option] of options.entries()) {
    const fooled = share(POINTS.lie, counts[i]!, believers(option, choices));
    points = add(points, Object.fromEntries(option.authors.map((id) => [id, fooled])));
  }
  return points;
}

/** Fewer answers than this say nothing about a lie. */
const ENOUGH_ANSWERS = 2;
/** "Almost everybody has believed": this part of those who could. */
const ALMOST_ALL = 2 / 3;

export function bluffHappenings(options: readonly Option[], choices: Choices, nameOf: (id: string) => string): Happening[] {
  if (Object.keys(choices).length < ENOUGH_ANSWERS) return [];
  const counts = countChoices(options, choices);
  const happenings: Happening[] = [];
  if (options.every(({ isTrue }, i) => !isTrue || counts[i] === 0)) happenings.push({ event: 'truth_nobody', name: null });
  const lies = options.flatMap((option, i) => (option.authors.length > 0 ? [{ option, count: counts[i]! }] : []));
  const best = lies.find(({ option, count }) => count >= ENOUGH_ANSWERS && count >= believers(option, choices) * ALMOST_ALL);
  if (best) {
    const { authors } = best.option;
    happenings.push({ event: 'lie_success', name: authors.length === 1 ? nameOf(authors[0]!) : null });
  }
  if (lies.length > 0 && lies.every(({ count }) => count === 0)) happenings.push({ event: 'lie_failed', name: null });
  return happenings;
}
