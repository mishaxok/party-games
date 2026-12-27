// "What will the hero do": the hero answers honestly, the others guess what it will be.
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
  score({ heroId, answers }) {
    const guesses = Object.entries(without(answers, heroId));
    const right = guesses.filter(([, guess]) => guess === answers[heroId]);
    return {
      ...Object.fromEntries(guesses.map(([id, guess]) => [id, guess === answers[heroId] ? POINTS.guess : 0])),
      [heroId]: share(POINTS.hero, right.length, guesses.length),
    };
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
