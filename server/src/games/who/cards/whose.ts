// "Whose fact is it?": everybody writes something about themselves on the same topic, then the facts
// are shown one by one and everybody guesses the author. The author presses a name too, not to be found out.
import type { Happening } from '../narrator.js';
import { POINTS, share } from '../scoring.js';
import { isSameText } from '../text.js';
import { closeWriting, entryOf, isReady, newWriting, saveDraft, sendTexts, textsSent, withoutWriter, writersOf, type Writing } from '../writing.js';
import { without, type CardModule } from './card.js';

/** The card as it is dealt: everything random about it is decided already. */
export interface WhoseCard {
  type: 'whose';
  id: string;
  /** The topic, the same for everybody. */
  text: string;
  /** Everybody, in the order their facts are shown. */
  order: readonly string[];
}

interface Turn {
  authorId: string;
  fact: string;
  /** Whose name is a right answer: the author, and whoever has written the same. */
  authors: readonly string[];
}

export interface WhoseData {
  order: readonly string[];
  /** Who is still in the room. */
  players: readonly string[];
  /** null: the time to write is over. */
  writing: Writing | null;
  /** The facts that are shown. The others are forgotten: nobody ever sees them. */
  turns: readonly Turn[];
  at: number;
  /** Whom the players can name, each everybody but themselves. */
  candidates: readonly string[];
  /** Player id -> whom they have named; the author's name is here too, but doesn't count. */
  choices: Readonly<Record<string, string>>;
  isOver: boolean;
}

export const MAX_FACT_LENGTH = 80;
/** With more players only so many facts are shown. */
export const MAX_FACTS = 6;
/** With fewer there is nothing to guess. */
export const MIN_FACTS = 3;
const WRITING_SECONDS = 60;
const CHOOSING_SECONDS = 25;
/** More names than this take longer to read. */
const MANY_NAMES = 6;
const SECONDS_PER_NAME = 2;
/** Fewer guesses than this say nothing about the company. */
const ENOUGH_GUESSES = 2;

const current = ({ turns, at }: WhoseData): Turn | undefined => turns[at];

/** The answers that count: everybody's but the author's. */
function guessesOf(data: WhoseData) {
  const turn = current(data);
  const guesses = Object.entries(data.choices)
    .filter(([id]) => id !== turn?.authorId)
    .map(([id, named]) => ({ id, named, isRight: turn?.authors.includes(named) ?? false }));
  return { guesses, wrong: guesses.filter(({ isRight }) => !isRight).length };
}

export const whose: CardModule<WhoseCard, WhoseData> = {
  type: 'whose',
  hasHero: false,
  withoutJokers: true,
  maySwap: ({ writing }) => writing !== null,
  begin: ({ order }, _heroId, playerIds) => ({
    order,
    players: playerIds,
    writing: newWriting(playerIds, MAX_FACT_LENGTH),
    turns: [],
    at: 0,
    candidates: playerIds,
    choices: {},
    isOver: false,
  }),
  seconds({ writing, candidates }) {
    if (writing) return WRITING_SECONDS;
    return CHOOSING_SECONDS + Math.max(0, candidates.length - 1 - MANY_NAMES) * SECONDS_PER_NAME;
  },
  // The author is waited for like everybody: the counter must not give them away.
  waitsFor: ({ writing, players }) => (writing ? writersOf(writing).filter((id) => players.includes(id)) : players),
  hasAnswered: ({ writing, choices }, playerId) => (writing ? isReady(writing, playerId) : Object.hasOwn(choices, playerId)),
  cannotDoWithout: () => null,
  submit(data, playerId, answer) {
    if (data.writing) {
      const writing = sendTexts(data.writing, playerId, answer);
      return writing && { ...data, writing };
    }
    if (typeof answer !== 'string' || answer === playerId || !data.candidates.includes(answer) || !data.players.includes(playerId)) return null;
    return { ...data, choices: { ...data.choices, [playerId]: answer } };
  },
  draft(data, playerId, texts) {
    const writing = data.writing && saveDraft(data.writing, playerId, texts);
    return writing && { ...data, writing };
  },
  endStep(data) {
    if (!data.writing) return { ...data, isOver: true };
    const written = Object.entries(textsSent(closeWriting(data.writing))).map(([id, [fact]]) => ({ id, fact: fact! }));
    const turns = data.order.flatMap((authorId): Turn[] => {
      const fact = written.find(({ id }) => id === authorId)?.fact;
      if (!fact) return [];
      return [{ authorId, fact, authors: written.filter((other) => other.id === authorId || isSameText(other.fact, fact)).map(({ id }) => id) }];
    });
    const isPlayed = turns.length >= MIN_FACTS;
    return {
      ...data,
      writing: null,
      turns: isPlayed ? turns.slice(0, MAX_FACTS) : [],
      // Whoever has left without a word can't be the author.
      candidates: data.candidates.filter((id) => data.players.includes(id) || written.some((other) => other.id === id)),
      isOver: !isPlayed,
    };
  },
  isShown: ({ isOver }) => isOver,
  goOn: (data) => (data.at + 1 < data.turns.length ? { ...data, at: data.at + 1, choices: {}, isOver: false } : null),
  playerLeft(data, playerId) {
    const players = data.players.filter((id) => id !== playerId);
    // What is shown already is not taken back.
    if (data.isOver) return { ...data, players };
    // A fact that has been sent stays in the game without its author.
    const { writing } = data;
    const hasSent = writing !== null && Object.hasOwn(textsSent(writing), playerId);
    return { ...data, players, writing: writing && !hasSent ? withoutWriter(writing, playerId) : writing, choices: without(data.choices, playerId) };
  },
  leaders: () => [],
  score(data) {
    const turn = current(data);
    if (!turn) return {};
    const { guesses, wrong } = guessesOf(data);
    // The whole sum is for finding every author there is, except oneself.
    const facts = (id: string) => data.turns.filter(({ authorId }) => authorId !== id).length;
    return {
      ...Object.fromEntries(guesses.map(({ id, isRight }) => [id, isRight ? share(POINTS.whose, 1, facts(id)) : 0])),
      // Not everybody's fact is shown when there are many: it would be unfair to the others.
      [turn.authorId]: data.order.length > MAX_FACTS ? 0 : share(POINTS.whoseHidden, wrong, guesses.length),
    };
  },
  facts(data) {
    const turn = current(data);
    if (!turn) return {};
    const { guesses, wrong } = guessesOf(data);
    return { ...Object.fromEntries(guesses.map(({ id, isRight }) => [id, { truths: isRight ? 1 : 0 }])), [turn.authorId]: { fooled: wrong } };
  },
  guessed(data) {
    const turn = current(data);
    return turn ? guessesOf(data).guesses.map(({ id, isRight }) => ({ guesserId: id, aboutId: turn.authorId, isRight })) : [];
  },
  happenings(data, nameOf): Happening[] {
    const turn = current(data);
    const { guesses, wrong } = guessesOf(data);
    return turn && guesses.length >= ENOUGH_GUESSES && wrong === guesses.length ? [{ event: 'whose_wrong', name: nameOf(turn.authorId) }] : [];
  },
  view(_card, data, playerId, revealed) {
    const { writing, turns, at, candidates, choices } = data;
    const turn = writing ? undefined : current(data);
    const { guesses } = guessesOf(data);
    return {
      type: 'whose',
      entry: writing && entryOf(writing, playerId),
      turn: turn ? { number: at + 1, total: turns.length, fact: turn.fact, isMine: playerId === turn.authorId } : null,
      candidates: turn ? candidates.filter((id) => id !== playerId) : [],
      mine: (playerId !== null ? choices[playerId] : null) ?? null,
      outcome:
        turn && revealed
          ? {
              authorId: turn.authorId,
              same: turn.authors.filter((id) => id !== turn.authorId),
              counts: Object.fromEntries(candidates.map((id) => [id, guesses.filter(({ named }) => named === id).length])),
              choices: Object.fromEntries(guesses.map(({ id, named }) => [id, named])),
            }
          : null,
    };
  },
};
