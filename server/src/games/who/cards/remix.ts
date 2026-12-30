// "In other people's words": a warm-up, whose answers are cut into words for the others; then a
// question answered with those words only; then the battles, as in "the funniest of all".
import { countWords, MIN_WARMUP_WORDS } from '@party/shared';
import { battleOf, type Task } from '../battles.js';
import { seeded } from '../../../random.js';
import { build, builtTexts, buildersOf, dealWords, isBuilt, newBuilding, withoutBuilder, wordEntryOf, type Building } from '../words.js';
import { closeWriting, entryOf, isReady, newWriting, saveDraft, sendTexts, textsSent, withoutWriter, writersOf, type Writing } from '../writing.js';
import { battleHappenings, battlePart, battlesBefore, battleScore, factsOfBattle, hasVoted, nextBattle, openBattle, voteIn, withoutPlayer, type Battles } from './battleSteps.js';
import type { CardModule } from './card.js';

const SECONDS = { warmup: 45, building: 75, voting: 20 };
export const MAX_WARMUP_LENGTH = 100;

/** The card as it is dealt. */
export interface RemixCard {
  type: 'remix';
  id: string;
  /** Of all its questions. */
  ids: readonly string[];
  /** Player id -> what they answer first: each something else, so that the words differ. */
  warmups: Readonly<Record<string, string>>;
  tasks: readonly Task[];
  common: readonly string[];
  spare: readonly string[];
  /** Chance for dealing the words, which are not known yet. */
  seed: number;
}

export interface RemixData extends Battles {
  card: RemixCard;
  /** null: the warm-up is over. */
  warmup: Writing | null;
  /** null: not yet, or the battles go on. */
  building: Building | null;
}

export const remix: CardModule<RemixCard, RemixData> = {
  type: 'remix',
  hasHero: false,
  withoutJokers: true,
  maySwap: () => false,
  begin: (card, _heroId, playerIds) => ({ card, warmup: newWriting(playerIds, MAX_WARMUP_LENGTH), building: null, ...battlesBefore(playerIds) }),
  seconds: ({ warmup, building }) => (warmup ? SECONDS.warmup : building ? SECONDS.building : SECONDS.voting),
  waitsFor: ({ warmup, building, voters }) => (warmup ? writersOf(warmup) : building ? buildersOf(building) : voters),
  hasAnswered(data, playerId) {
    if (data.warmup) return isReady(data.warmup, playerId);
    return data.building ? isBuilt(data.building, playerId) : hasVoted(data, playerId);
  },
  cannotDoWithout: () => null,
  submit(data, playerId, answer) {
    if (data.warmup) {
      const warmup = sendTexts(data.warmup, playerId, answer);
      if (!warmup || countWords(textsSent(warmup)[playerId]![0]!) < MIN_WARMUP_WORDS) return null;
      return { ...data, warmup };
    }
    if (data.building) {
      const building = build(data.building, playerId, answer, true);
      return building && { ...data, building };
    }
    return voteIn(data, playerId, answer);
  },
  draft(data, playerId, typed) {
    if (data.warmup) {
      const warmup = saveDraft(data.warmup, playerId, typed);
      return warmup && { ...data, warmup };
    }
    const building = data.building && build(data.building, playerId, typed, false);
    return building && { ...data, building };
  },
  endStep(data) {
    const { card, warmup, building, players } = data;
    if (warmup) {
      // However few words there are, they are used; spare ones make up for the rest.
      const written = Object.entries(textsSent(closeWriting(warmup))).map(([id, [text]]) => [id, text!]);
      const dealt = dealWords(Object.fromEntries(written), players, card, seeded(card.seed));
      return { ...data, warmup: null, building: newBuilding(dealt, card.common) };
    }
    if (building) {
      const answers = builtTexts(building);
      return openBattle({ ...data, building: null, battles: card.tasks.flatMap((task) => battleOf(task, answers) ?? []) }, 0);
    }
    return { ...data, isOver: true };
  },
  isShown: ({ isOver }) => isOver,
  goOn: nextBattle,
  playerLeft: (data, playerId) => ({
    ...withoutPlayer(data, playerId),
    warmup: data.warmup && withoutWriter(data.warmup, playerId),
    building: data.building && withoutBuilder(data.building, playerId),
  }),
  leaders: () => [],
  score: battleScore,
  // Not the length: the words are not their own.
  facts: factsOfBattle,
  happenings: battleHappenings,
  view({ warmups, tasks }, data, playerId, revealed) {
    const { warmup, building } = data;
    if (!warmup && !building) return { type: 'remix', entry: null, words: null, ...battlePart(data, playerId, revealed) };
    const task = tasks.find(({ authors }) => playerId !== null && authors.includes(playerId));
    const own = warmup ? (playerId === null ? undefined : warmups[playerId]) : task?.text;
    return {
      type: 'remix',
      text: own ?? '',
      entry: warmup && entryOf(warmup, playerId),
      words: building && wordEntryOf(building, playerId),
      battle: null,
      mine: null,
    };
  },
};
