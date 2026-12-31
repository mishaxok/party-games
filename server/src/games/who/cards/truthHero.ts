// "The truth about the hero": the hero writes the truth about themselves, the others lie about them
// at the same time; then the others look for the truth, and the hero watches them.
import {
  bluffHappenings, bluffPoints, chosenOf, countChoices, isTruth, mayChoose, optionsOf, truthOf, type Choices, type Option,
} from '../bluffs.js';
import { heroHappenings } from '../narrator.js';
import { add, POINTS, share } from '../scoring.js';
import { closeWriting, entryOf, isReady, newWriting, saveDraft, sendTexts, textsSent, withoutWriter, writersOf, type Writing } from '../writing.js';
import { without, type CardModule } from './card.js';
import { choosingSeconds, MAX_LIE_LENGTH, WRITING_SECONDS } from './truthWorld.js';

/** The question as it is dealt: everything random about it is decided already. */
export interface HeroTruthCard {
  type: 'truthHero';
  id: string;
  /** With {hero}. */
  text: string;
  hint: string;
  decoys: readonly string[];
  /** For `optionsOf`. */
  places: readonly number[];
}

export interface HeroTruthData {
  card: Pick<HeroTruthCard, 'decoys' | 'places'>;
  heroId: string;
  /** Written before it began (an evening of lies about us): then the hero doesn't write now. null: they do. */
  truth: string | null;
  /** Everybody it was dealt to, those who have left too: their lies stay. */
  dealtTo: readonly string[];
  /** Who is still in the room. */
  players: readonly string[];
  /** null: the time to write is over. */
  writing: Writing | null;
  /** Empty: they still write, or the hero has not written the truth. */
  options: readonly Option[];
  /** Whose lie is the truth. They choose like everybody and hear of it only on the reveal: it is their answer. */
  matched: readonly string[];
  choices: Choices;
  isOver: boolean;
}

/** The choices that count. */
const counted = ({ choices, matched }: HeroTruthData): Choices => Object.fromEntries(Object.entries(choices).filter(([id]) => !matched.includes(id)));

/** How many have found the truth, of how many. */
function foundBy(data: HeroTruthData) {
  const choices = counted(data);
  const chosen = Object.values(choices).filter((i) => data.options[i]!.isTrue).length;
  return { right: chosen + data.matched.length, all: Object.keys(choices).length + data.matched.length };
}

/** The player's own option: for whoever has written the truth it is the truth. */
function ownOf({ options, matched, heroId }: HeroTruthData, playerId: string): number | null {
  const knowsTruth = playerId === heroId || matched.includes(playerId);
  const own = options.findIndex(({ authors, isTrue }) => (isTrue ? knowsTruth : authors.includes(playerId)));
  return own === -1 ? null : own;
}

/** `truth`: what the hero has written before, if they have. */
export const beginHeroTruth = ({ decoys, places }: HeroTruthCard, heroId: string, playerIds: readonly string[], truth: string | null): HeroTruthData => ({
  card: { decoys, places },
  heroId,
  truth,
  dealtTo: playerIds,
  players: playerIds,
  writing: newWriting(truth === null ? playerIds : playerIds.filter((id) => id !== heroId), MAX_LIE_LENGTH),
  options: [],
  matched: [],
  choices: {},
  isOver: false,
});

export const truthHero: CardModule<HeroTruthCard, HeroTruthData> = {
  type: 'truthHero',
  hasHero: true,
  withoutJokers: true,
  maySwap: ({ writing, heroId }, playerId) => writing !== null && playerId === heroId,
  begin: (card, heroId, playerIds) => beginHeroTruth(card, heroId!, playerIds, null),
  seconds: ({ writing, options }) => (writing ? WRITING_SECONDS : choosingSeconds(options.length)),
  waitsFor: ({ writing, players, heroId }) => (writing ? writersOf(writing) : players.filter((id) => id !== heroId)),
  hasAnswered({ writing, options, choices, heroId }, playerId) {
    if (writing) return isReady(writing, playerId);
    return playerId === heroId ? options.length > 0 : Object.hasOwn(choices, playerId);
  },
  cannotDoWithout: ({ heroId }) => heroId,
  submit(data, playerId, answer) {
    if (data.writing) {
      const writing = sendTexts(data.writing, playerId, answer);
      return writing && { ...data, writing };
    }
    if (playerId === data.heroId || !data.players.includes(playerId)) return null;
    if (!mayChoose(data.options, playerId, answer) || answer === ownOf(data, playerId)) return null;
    return { ...data, choices: { ...data.choices, [playerId]: answer } };
  },
  draft(data, playerId, texts) {
    const writing = data.writing && saveDraft(data.writing, playerId, texts);
    return writing && { ...data, writing };
  },
  endStep(data) {
    if (!data.writing) return { ...data, isOver: true };
    const written = Object.fromEntries(Object.entries(textsSent(closeWriting(data.writing))).map(([id, [text]]) => [id, text!]));
    const truth = data.truth ?? written[data.heroId];
    // The trip cancels the card: there is nothing to look for.
    if (!truth) return { ...data, writing: null, isOver: true };
    const { decoys, places } = data.card;
    const lies = without(written, data.heroId);
    const fact = { truth, accept: [], decoys: decoys.filter((decoy) => !isTruth({ truth, accept: [] }, decoy)) };
    const matched = Object.keys(lies).filter((id) => isTruth(fact, lies[id]!));
    return { ...data, writing: null, matched, options: optionsOf(fact, data.dealtTo, lies, places) };
  },
  isShown: ({ isOver }) => isOver,
  playerLeft(data, playerId) {
    if (playerId === data.heroId) return 'cancelled';
    return {
      ...data,
      players: data.players.filter((id) => id !== playerId),
      writing: data.writing && withoutWriter(data.writing, playerId),
      matched: data.matched.filter((id) => id !== playerId),
      choices: without(data.choices, playerId),
    };
  },
  leaders: () => [],
  score(data) {
    const { right, all } = foundBy(data);
    const points = add(bluffPoints(data.options, counted(data)), Object.fromEntries(data.matched.map((id) => [id, POINTS.truth])));
    return { ...points, [data.heroId]: share(POINTS.hero, right, all) };
  },
  facts(data) {
    const { options, players, heroId, matched } = data;
    const choices = counted(data);
    const counts = countChoices(options, choices);
    const { right, all } = foundBy(data);
    const others = players.filter((id) => id !== heroId);
    return {
      ...Object.fromEntries(
        others.map((id) => {
          const own = options.findIndex(({ authors }) => authors.includes(id));
          return [id, { fooled: counts[own] ?? 0, truths: matched.includes(id) || options[choices[id]!]?.isTrue ? 1 : 0 }];
        }),
      ),
      [heroId]: { guesses: all, guessed: right },
    };
  },
  guessed(data) {
    const { heroId, matched, options } = data;
    const right = matched.map((id) => ({ guesserId: id, aboutId: heroId, isRight: true }));
    return [...right, ...Object.entries(counted(data)).map(([id, i]) => ({ guesserId: id, aboutId: heroId, isRight: options[i]!.isTrue }))];
  },
  happenings(data, nameOf) {
    const { right, all } = foundBy(data);
    const lies = bluffHappenings(data.options, counted(data), nameOf);
    // Somebody has written the truth instead of choosing it.
    return [...heroHappenings(right, all, nameOf(data.heroId)), ...lies.filter(({ event }) => event !== 'truth_nobody' || right === 0)];
  },
  view({ hint }, data, playerId, revealed) {
    const { heroId, writing, options, matched, choices } = data;
    const isOpen = options.length > 0;
    return {
      type: 'truthHero',
      heroId,
      turn: null,
      survey: null,
      hint,
      entry: writing && entryOf(writing, playerId),
      options: isOpen ? options.map(({ text }) => text) : null,
      own: playerId === null ? null : ownOf(data, playerId),
      mine: (playerId !== null ? choices[playerId] : null) ?? null,
      // Nobody else sees it: the last ones to choose would follow the others.
      watching: isOpen && !revealed && playerId === heroId ? chosenOf(options, choices) : null,
      outcome: revealed && isOpen ? { truth: truthOf(options), authors: options.map(({ authors }) => [...authors]), matched: [...matched], ...chosenOf(options, counted(data)) } : null,
    };
  },
};
