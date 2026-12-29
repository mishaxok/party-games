// The final, "two truths and a lie": everybody writes them about themselves, then the others look for
// the lie, one author after another.
import type { WhoLength } from '@party/shared';
import { chosenOf, type Choices } from '../bluffs.js';
import type { Happening } from '../narrator.js';
import { FINAL, share } from '../scoring.js';
import { isSameText } from '../text.js';
import { closeWriting, entryOf, isReady, newWriting, saveDraft, sendTexts, textsSent, withoutWriter, writersOf, type Writing } from '../writing.js';
import { without, type CardModule } from './card.js';

/** The final as it is dealt: everything random about it is decided already. */
export interface FinalCard {
  type: 'twoTruths';
  id: string;
  /** Points depend on it. */
  length: WhoLength;
  /** Everybody, in the order they are spoken about. */
  order: readonly string[];
  /** Player id -> in what order their statements are shown: people put the lie in the same place again and again. */
  places: Readonly<Record<string, readonly number[]>>;
}

/** What one player has said about themselves, as the others see it. */
interface Turn {
  authorId: string;
  statements: readonly { text: string; isLie: boolean }[];
}

export interface FinalData {
  card: Pick<FinalCard, 'length' | 'order' | 'places'>;
  /** Who is still in the room. */
  players: readonly string[];
  /** null: the time to write is over. */
  writing: Writing | null;
  /** Of everybody who has written enough. */
  turns: readonly Turn[];
  /** Which of them is on; there is none if nobody has written or everybody left to speak about has gone. */
  at: number;
  choices: Choices;
  isOver: boolean;
}

export const MAX_STATEMENT_LENGTH = 80;
const WRITING_SECONDS = 100;
const CHOOSING_SECONDS = 25;
/** So many players, and there is less time for each. */
const MANY_PLAYERS = 7;
const CHOOSING_SECONDS_OF_MANY = 18;

/** The fields on the phone: two truths, then the lie. */
const LIE = 2;
const FIELDS = 3;

/** A lie and at least one truth, or there is nothing to look for. The same thing twice counts once. */
function turnOf(authorId: string, texts: readonly string[], places: readonly number[]): Turn | null {
  const lie = texts[LIE]!;
  const isExtra = (i: number) => texts[i] === '' || (i !== LIE && isSameText(texts[i]!, lie)) || (i === 1 && isSameText(texts[0]!, texts[1]!));
  const statements = places.filter((i) => !isExtra(i)).map((i) => ({ text: texts[i]!, isLie: i === LIE }));
  return lie !== '' && statements.length > 1 ? { authorId, statements } : null;
}

const current = ({ turns, at }: FinalData): Turn | undefined => turns[at];

/** From this one on, the first whose author is still here. */
function openTurn(data: FinalData, from: number): FinalData {
  const next = data.turns.findIndex(({ authorId }, i) => i >= from && data.players.includes(authorId));
  const at = next === -1 ? data.turns.length : next;
  return { ...data, at, choices: {}, isOver: next === -1 };
}

/** Of those who have answered: who has found the lie and who has believed it. */
function guessesOf(data: FinalData) {
  const turn = current(data);
  const guesses = Object.entries(data.choices).map(([id, i]) => ({ id, isRight: turn?.statements[i]?.isLie ?? false }));
  return { guesses, fooled: guesses.filter(({ isRight }) => !isRight).length };
}

const guessers = (data: FinalData) => {
  const authorId = current(data)?.authorId;
  // The author has gone in the middle of it: nobody has to look for their lie.
  return authorId !== undefined && data.players.includes(authorId) ? data.players.filter((id) => id !== authorId) : [];
};

export const twoTruths: CardModule<FinalCard, FinalData> = {
  type: 'twoTruths',
  hasHero: false,
  withoutJokers: true,
  maySwap: () => false,
  // It has no question to remember.
  shownIds: () => [],
  begin: ({ length, order, places }, _heroId, playerIds) => ({
    card: { length, order, places },
    players: playerIds,
    writing: newWriting(playerIds, MAX_STATEMENT_LENGTH, FIELDS),
    turns: [],
    at: 0,
    choices: {},
    isOver: false,
  }),
  seconds({ writing, card }) {
    if (writing) return WRITING_SECONDS;
    return card.order.length >= MANY_PLAYERS ? CHOOSING_SECONDS_OF_MANY : CHOOSING_SECONDS;
  },
  waitsFor: (data) => (data.writing ? writersOf(data.writing) : guessers(data)),
  hasAnswered(data, playerId) {
    if (data.writing) return isReady(data.writing, playerId);
    return playerId === current(data)?.authorId || Object.hasOwn(data.choices, playerId);
  },
  cannotDoWithout: () => null,
  submit(data, playerId, answer) {
    if (data.writing) {
      const writing = sendTexts(data.writing, playerId, answer);
      if (!writing) return null;
      const [a, b, lie] = textsSent(writing)[playerId]! as [string, string, string];
      return isSameText(a, b) || isSameText(a, lie) || isSameText(b, lie) ? null : { ...data, writing };
    }
    if (!guessers(data).includes(playerId) || typeof answer !== 'number' || !current(data)?.statements[answer]) return null;
    return { ...data, choices: { ...data.choices, [playerId]: answer } };
  },
  draft(data, playerId, texts) {
    const writing = data.writing && saveDraft(data.writing, playerId, texts);
    return writing && { ...data, writing };
  },
  endStep(data) {
    if (data.writing) {
      const written = textsSent(closeWriting(data.writing));
      const turns = data.card.order.flatMap((id) => (written[id] ? (turnOf(id, written[id], data.card.places[id]!) ?? []) : []));
      return openTurn({ ...data, writing: null, turns }, 0);
    }
    const isAuthorHere = data.players.includes(current(data)!.authorId);
    return isAuthorHere ? { ...data, isOver: true } : openTurn(data, data.at + 1);
  },
  isShown: ({ isOver }) => isOver,
  goOn(data) {
    const next = openTurn(data, data.at + 1);
    return next.isOver ? null : next;
  },
  playerLeft(data, playerId) {
    const players = data.players.filter((id) => id !== playerId);
    // What is shown already is not taken back.
    if (data.isOver) return { ...data, players };
    return { ...data, players, writing: data.writing && withoutWriter(data.writing, playerId), choices: without(data.choices, playerId) };
  },
  leaders: () => [],
  score(data) {
    const turn = current(data);
    if (!turn) return {};
    const { found, fooling } = FINAL[data.card.length];
    const { guesses, fooled } = guessesOf(data);
    // The whole sum is for finding every lie there is, except one's own.
    const lies = (id: string) => data.turns.filter(({ authorId }) => authorId !== id).length;
    return {
      ...Object.fromEntries(guesses.map(({ id, isRight }) => [id, isRight ? share(found, 1, lies(id)) : 0])),
      [turn.authorId]: share(fooling, fooled, guesses.length),
    };
  },
  facts(data) {
    const turn = current(data);
    if (!turn) return {};
    const { guesses, fooled } = guessesOf(data);
    return { ...Object.fromEntries(guesses.map(({ id, isRight }) => [id, { truths: isRight ? 1 : 0 }])), [turn.authorId]: { fooled } };
  },
  happenings(data, nameOf): Happening[] {
    const turn = current(data);
    const { guesses, fooled } = guessesOf(data);
    if (!turn || guesses.length < 2) return [];
    if (fooled === 0) return [{ event: 'lie_failed', name: null }];
    return fooled * 3 >= guesses.length * 2 ? [{ event: 'lie_success', name: nameOf(turn.authorId) }] : [];
  },
  view(_card, data, playerId, revealed) {
    const { writing, turns, at, choices } = data;
    const turn = writing ? undefined : current(data);
    const statements = turn?.statements ?? [];
    const chosen = () => chosenOf(statements.map(({ text }) => ({ text, isTrue: false, authors: [] })), choices);
    return {
      type: 'twoTruths',
      entry: writing && entryOf(writing, playerId),
      turn: turn ? { authorId: turn.authorId, number: at + 1, total: turns.length, statements: statements.map(({ text }) => text) } : null,
      mine: (playerId !== null ? choices[playerId] : null) ?? null,
      // Nobody else sees it: the last ones to choose would follow the others.
      watching: turn && !revealed && playerId === turn.authorId ? chosen() : null,
      outcome: turn && revealed ? { lie: statements.findIndex(({ isLie }) => isLie), ...chosen() } : null,
    };
  },
};
