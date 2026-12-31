// "What will the hero do": the hero answers honestly, the others guess what it will be.
import { heroHappenings } from '../narrator.js';
import { POINTS, share } from '../scoring.js';
import type { TripCard } from '../plan.js';
import { without, type CardModule } from './card.js';

type HeroCard = Extract<TripCard, { type: 'hero' }>;

export interface HeroData {
  heroId: string;
  waitsFor: readonly string[];
  options: number;
  /** player id -> the number of an option: the hero's own answer and the guesses of the others. */
  answers: Readonly<Record<string, number>>;
}

const SECONDS = 30;

/** The guesses, and how many of them are right. */
function guessesOf({ heroId, answers }: HeroData) {
  const guesses = Object.entries(without(answers, heroId));
  return { guesses, right: guesses.filter(([, guess]) => guess === answers[heroId]).length };
}

export const hero: CardModule<HeroCard, HeroData> = {
  type: 'hero',
  hasHero: true,
  begin: (card, heroId, playerIds) => ({ heroId: heroId!, waitsFor: playerIds, options: card.options.length, answers: {} }),
  seconds: () => SECONDS,
  waitsFor: (data) => data.waitsFor,
  hasAnswered: ({ answers }, playerId) => Object.hasOwn(answers, playerId),
  cannotDoWithout: ({ heroId }) => heroId,
  submit(data, playerId, answer) {
    if (typeof answer !== 'number' || !Number.isInteger(answer) || answer < 0 || answer >= data.options) return null;
    return { ...data, answers: { ...data.answers, [playerId]: answer } };
  },
  playerLeft(data, playerId) {
    if (playerId === data.heroId) return 'cancelled';
    return { ...data, waitsFor: data.waitsFor.filter((id) => id !== playerId), answers: without(data.answers, playerId) };
  },
  leaders: () => [],
  score(data) {
    const { heroId, answers } = data;
    const { guesses, right } = guessesOf(data);
    return {
      ...Object.fromEntries(guesses.map(([id, guess]) => [id, guess === answers[heroId] ? POINTS.guess : 0])),
      [heroId]: share(POINTS.hero, right, guesses.length),
    };
  },
  facts(data) {
    const { guesses, right } = guessesOf(data);
    return { [data.heroId]: { guesses: guesses.length, guessed: right } };
  },
  guessed: ({ heroId, answers }) =>
    Object.entries(without(answers, heroId)).map(([id, guess]) => ({ guesserId: id, aboutId: heroId, isRight: guess === answers[heroId] })),
  matched(data) {
    const { guesses, right } = guessesOf(data);
    return guesses.length > 0 && right === guesses.length;
  },
  happenings(data, nameOf) {
    const { guesses, right } = guessesOf(data);
    return heroHappenings(right, guesses.length, nameOf(data.heroId));
  },
  view({ options, optionsKind }, { heroId, answers }, playerId, revealed) {
    const answer = answers[heroId];
    return {
      type: 'hero',
      heroId,
      options: [...options],
      pictures: optionsKind === 'emoji',
      mine: (playerId !== null ? answers[playerId] : undefined) ?? null,
      truth: revealed && answer !== undefined ? { answer, guesses: without(answers, heroId) } : null,
    };
  },
};
