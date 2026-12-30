// "Out of context": everybody answers an ordinary question, then somebody else's answer is given a
// headline that makes it ridiculous; all the pairs are on the screens at once, and the funniest gets the votes.
import type { Happening } from '../narrator.js';
import { add, contextPoints, type Points } from '../scoring.js';
import type { CardFacts } from '../tally.js';
import { closeWriting, entryOf, isReady, newWriting, saveDraft, sendTexts, textsSent, withoutWriter, writersOf, type Writing } from '../writing.js';
import { without, type CardModule } from './card.js';

const SECONDS = { answer: 45, headline: 60, voting: 30 };
/** More pairs than this take longer to read. */
const EASY_PAIRS = 6;
const SECONDS_PER_EXTRA = 2;
export const MAX_ANSWER_LENGTH = 80;
export const MAX_HEADLINE_LENGTH = 60;

/** The card as it is dealt. */
export interface ContextCard {
  type: 'context';
  id: string;
  /** Of all its questions. */
  ids: readonly string[];
  /** Player id -> their own question. */
  questions: Readonly<Record<string, string>>;
  /** Everybody gets the answer of the next one here who has written any. Never sent. */
  circle: readonly string[];
  /** In what order the pairs come: another one, or each headline would stand next to its author's answer. */
  places: readonly string[];
}

interface Pair {
  /** Who has written the headline. */
  authorId: string;
  /** Whose answer it is about. */
  victimId: string;
  answer: string;
  headline: string;
}

export interface ContextData {
  card: ContextCard;
  /** Who is still in the room. */
  players: readonly string[];
  /** null: the answers are written. */
  answers: Writing | null;
  /** Player id -> what they have answered. */
  answered: Readonly<Record<string, string>>;
  /** Player id -> whose answer they write a headline for. */
  victims: Readonly<Record<string, string>>;
  /** null: not yet, or the headlines are written. */
  headlines: Writing | null;
  pairs: readonly Pair[];
  voters: readonly string[];
  /** Voter id -> the number of the pair. */
  votes: Readonly<Record<string, number>>;
  isOver: boolean;
}

/** Neither one's own headline nor one's own answer: both bring points. */
const isOwn = ({ authorId, victimId }: Pair, playerId: string) => authorId === playerId || victimId === playerId;

/** Player id -> whose answer they get: nobody their own. Whoever has given none gets one that somebody else has too. */
function victimsOf({ circle }: ContextCard, answered: Readonly<Record<string, string>>, players: readonly string[]): Record<string, string> {
  const written = (id: string) => Object.hasOwn(answered, id);
  if (circle.filter(written).length < 2) return {};
  return Object.fromEntries(
    circle.flatMap((id, i) => {
      const next = [...circle.slice(i + 1), ...circle.slice(0, i)].find(written);
      return next !== undefined && players.includes(id) ? [[id, next]] : [];
    }),
  );
}

const firstTexts = (writing: Writing): Record<string, string> =>
  Object.fromEntries(Object.entries(textsSent(closeWriting(writing))).map(([id, [text]]) => [id, text!]));

const countsOf = ({ pairs, votes }: ContextData) => pairs.map((_, i) => Object.values(votes).filter((option) => option === i).length);

function openVoting(data: ContextData, pairs: readonly Pair[]): ContextData {
  // One pair is nothing to choose from.
  const voters = pairs.length > 1 ? data.players.filter((id) => pairs.some((pair) => !isOwn(pair, id))) : [];
  return { ...data, headlines: null, pairs, voters, isOver: voters.length === 0 };
}

export const context: CardModule<ContextCard, ContextData> = {
  type: 'context',
  hasHero: false,
  withoutJokers: true,
  maySwap: () => false,
  begin: (card, _heroId, players) => ({
    card, players, answers: newWriting(players, MAX_ANSWER_LENGTH), answered: {}, victims: {}, headlines: null, pairs: [], voters: [], votes: {}, isOver: false,
  }),
  seconds: ({ answers, headlines, pairs }) =>
    answers ? SECONDS.answer : headlines ? SECONDS.headline : SECONDS.voting + Math.max(0, pairs.length - EASY_PAIRS) * SECONDS_PER_EXTRA,
  waitsFor: ({ answers, headlines, voters }) => (answers ?? headlines ? writersOf((answers ?? headlines)!) : voters),
  hasAnswered({ answers, headlines, votes }, playerId) {
    const writing = answers ?? headlines;
    return writing ? isReady(writing, playerId) : Object.hasOwn(votes, playerId);
  },
  cannotDoWithout: () => null,
  submit(data, playerId, answer) {
    if (data.answers) {
      const answers = sendTexts(data.answers, playerId, answer);
      return answers && { ...data, answers };
    }
    if (data.headlines) {
      const headlines = sendTexts(data.headlines, playerId, answer);
      return headlines && { ...data, headlines };
    }
    const pair = typeof answer === 'number' ? data.pairs[answer] : undefined;
    if (!pair || !data.voters.includes(playerId) || isOwn(pair, playerId)) return null;
    return { ...data, votes: { ...data.votes, [playerId]: answer as number } };
  },
  draft(data, playerId, texts) {
    if (data.answers) {
      const answers = saveDraft(data.answers, playerId, texts);
      return answers && { ...data, answers };
    }
    const headlines = data.headlines && saveDraft(data.headlines, playerId, texts);
    return headlines && { ...data, headlines };
  },
  endStep(data) {
    const { card, answers, headlines, answered, victims, players } = data;
    if (answers) {
      const texts = firstTexts(answers);
      const next = victimsOf(card, texts, players);
      const writers = Object.keys(next);
      return { ...data, answers: null, answered: texts, victims: next, headlines: writers.length > 0 ? newWriting(writers, MAX_HEADLINE_LENGTH) : null, isOver: writers.length === 0 };
    }
    if (headlines) {
      const texts = firstTexts(headlines);
      const pairs = card.places.flatMap((authorId) => {
        const victimId = victims[authorId]!;
        return Object.hasOwn(texts, authorId) ? [{ authorId, victimId, answer: answered[victimId]!, headline: texts[authorId]! }] : [];
      });
      return openVoting(data, pairs);
    }
    return { ...data, isOver: true };
  },
  isShown: ({ isOver }) => isOver,
  /** What they have written stays in the game. */
  playerLeft(data, playerId) {
    const players = data.players.filter((id) => id !== playerId);
    // What is shown already is not taken back.
    if (data.isOver) return { ...data, players };
    return {
      ...data,
      players,
      answers: data.answers && withoutWriter(data.answers, playerId),
      headlines: data.headlines && withoutWriter(data.headlines, playerId),
      voters: data.voters.filter((id) => id !== playerId),
      votes: without(data.votes, playerId),
    };
  },
  leaders: () => [],
  score(data) {
    const counts = countsOf(data);
    return data.pairs.reduce<Points>((sum, { authorId, victimId }, i) => {
      const { author, victim } = contextPoints(counts[i]!, Object.keys(data.votes).length, data.pairs.length);
      return add(sum, add({ [authorId]: author }, { [victimId]: victim }));
    }, {});
  },
  facts(data): Record<string, CardFacts> {
    const counts = countsOf(data);
    return Object.fromEntries(data.pairs.map(({ authorId, headline }, i) => [authorId, { laughs: counts[i]!, texts: 1, letters: headline.length }]));
  },
  happenings(data): Happening[] {
    const [first, second] = countsOf(data).sort((a, b) => b - a);
    return first !== undefined && first > 0 && first === second ? [{ event: 'quip_tie', name: null }] : [];
  },
  view({ questions }, data, playerId, revealed) {
    const { answers, headlines, answered, victims, pairs, voters, votes } = data;
    const writing = answers ?? headlines;
    const victimId = headlines && playerId !== null && Object.hasOwn(victims, playerId) ? victims[playerId]! : null;
    return {
      type: 'context',
      // Only your own question: the one behind somebody else's answer would spoil the headline.
      text: (answers && playerId !== null ? questions[playerId] : '') ?? '',
      entry: writing && entryOf(writing, playerId),
      quote: victimId === null ? null : { playerId: victimId, answer: answered[victimId]! },
      pairs: writing || pairs.length === 0 ? null : pairs.map(({ headline, answer, victimId: about }) => ({ headline, answer, victimId: about })),
      own: playerId === null ? [] : pairs.flatMap((pair, i) => (isOwn(pair, playerId) ? [i] : [])),
      canVote: playerId !== null && voters.includes(playerId),
      mine: (playerId !== null ? votes[playerId] : null) ?? null,
      outcome: revealed && pairs.length > 0
        ? {
            authors: pairs.map(({ authorId }) => authorId),
            questions: pairs.map(({ victimId: about }) => questions[about]!),
            counts: countsOf(data),
            voted: pairs.length > 1,
            votes: { ...votes },
          }
        : null,
    };
  },
};
