// The evening of lies about us: everybody writes the truth about themselves at once, each to a question
// of their own; then the heroes come one by one, and every turn is "the truth about the hero" (truthHero.ts)
// with the truth written already.
import { closeWriting, entryOf, isReady, newWriting, saveDraft, sendTexts, textsSent, withoutWriter, writersOf, type Writing } from '../writing.js';
import type { CardModule } from './card.js';
import { beginHeroTruth, truthHero, type HeroTruthCard, type HeroTruthData } from './truthHero.js';
import { MAX_LIE_LENGTH, WRITING_SECONDS } from './truthWorld.js';

/** With more players only so many of the truths are played, or the evening would never end. */
export const MAX_HEROES = 6;

/** The evening as it is dealt: everything random about it is decided already. */
export interface AboutUsCard {
  type: 'aboutUs';
  id: string;
  /** Player id -> their question; the name is in it already. */
  questions: Readonly<Record<string, HeroTruthCard>>;
  /** Everybody, in the order they are spoken about. */
  order: readonly string[];
}

export interface AboutUsData {
  questions: AboutUsCard['questions'];
  order: readonly string[];
  /** Who is still in the room. */
  players: readonly string[];
  /** null: the time to write the truth is over. */
  survey: Writing | null;
  /** The truths that are played. The others are forgotten together with the survey: nobody ever sees them. */
  turns: readonly { heroId: string; truth: string }[];
  at: number;
  /** The turn that is on; null: they still write, or there is nobody (left) to speak about. */
  turn: HeroTruthData | null;
}

const isMany = ({ order }: Pick<AboutUsData, 'order'>) => order.length > MAX_HEROES;

/** From this one on, the first whose hero is still here. */
function openTurn(data: AboutUsData, from: number): AboutUsData {
  const at = data.turns.findIndex(({ heroId }, i) => i >= from && data.players.includes(heroId));
  if (at === -1) return { ...data, at: data.turns.length, turn: null };
  const { heroId, truth } = data.turns[at]!;
  return { ...data, at, turn: beginHeroTruth(data.questions[heroId]!, heroId, data.players, truth) };
}

/** The hero has gone in the middle of their turn: what they wrote goes with them. */
const isAbandoned = ({ turn, players }: AboutUsData) => turn !== null && !turn.isOver && !players.includes(turn.heroId);

/** Another question for one player: nobody else has to begin anew. */
export function changeQuestion(data: AboutUsData, playerId: string, question: HeroTruthCard): AboutUsData {
  const { survey } = data;
  return {
    ...data,
    questions: { ...data.questions, [playerId]: question },
    survey: survey && { ...survey, entries: { ...survey.entries, ...newWriting([playerId], MAX_LIE_LENGTH).entries } },
  };
}

export const aboutUs: CardModule<AboutUsCard, AboutUsData> = {
  type: 'aboutUs',
  hasHero: false,
  withoutJokers: true,
  maySwap: ({ survey }, playerId) => survey !== null && Object.hasOwn(survey.entries, playerId),
  shownIds: ({ questions }) => Object.values(questions).map(({ id }) => id),
  begin: ({ questions, order }, _heroId, playerIds) => ({
    questions,
    order,
    players: playerIds,
    survey: newWriting(playerIds, MAX_LIE_LENGTH),
    turns: [],
    at: 0,
    turn: null,
  }),
  seconds: ({ turn }) => (turn ? truthHero.seconds(turn) : WRITING_SECONDS),
  waitsFor(data) {
    if (data.survey) return writersOf(data.survey);
    return data.turn && !isAbandoned(data) ? truthHero.waitsFor(data.turn) : [];
  },
  hasAnswered({ survey, turn }, playerId) {
    if (survey) return isReady(survey, playerId);
    return turn !== null && (playerId === turn.heroId || truthHero.hasAnswered(turn, playerId));
  },
  cannotDoWithout: () => null,
  submit(data, playerId, answer) {
    if (data.survey) {
      const survey = sendTexts(data.survey, playerId, answer);
      return survey && { ...data, survey };
    }
    const turn = data.turn && truthHero.submit(data.turn, playerId, answer);
    return turn && { ...data, turn };
  },
  draft(data, playerId, texts) {
    if (data.survey) {
      const survey = saveDraft(data.survey, playerId, texts);
      return survey && { ...data, survey };
    }
    const turn = data.turn && truthHero.draft!(data.turn, playerId, texts);
    return turn && { ...data, turn };
  },
  endStep(data) {
    if (data.survey) {
      const written = textsSent(closeWriting(data.survey));
      const turns = data.order.flatMap((heroId) => (written[heroId] ? [{ heroId, truth: written[heroId][0]! }] : []));
      return openTurn({ ...data, survey: null, turns: turns.slice(0, MAX_HEROES) }, 0);
    }
    if (isAbandoned(data)) return openTurn(data, data.at + 1);
    return { ...data, turn: data.turn && truthHero.endStep!(data.turn) };
  },
  isShown: ({ survey, turn }) => survey === null && (turn === null || turn.isOver),
  goOn(data) {
    const next = openTurn(data, data.at + 1);
    return next.turn && next;
  },
  playerLeft(data, playerId) {
    const { survey, turn } = data;
    const left = { ...data, players: data.players.filter((id) => id !== playerId), survey: survey && withoutWriter(survey, playerId) };
    // What is shown already is not taken back.
    if (!turn || turn.isOver) return left;
    const without = truthHero.playerLeft(turn, playerId);
    return without === 'cancelled' ? left : { ...left, turn: without };
  },
  leaders: () => [],
  score(data) {
    if (!data.turn) return {};
    const points = truthHero.score(data.turn);
    // Not everybody gets to be the hero: it would be unfair to those who don't.
    return isMany(data) ? { ...points, [data.turn.heroId]: 0 } : points;
  },
  facts: ({ turn }) => (turn ? truthHero.facts(turn) : {}),
  guessed: ({ turn }) => (turn ? truthHero.guessed!(turn) : []),
  happenings: ({ turn }, nameOf, anonymous) => (turn ? truthHero.happenings(turn, nameOf, anonymous) : []),
  view(_card, data, playerId, revealed) {
    const { questions, survey, turn, turns, at } = data;
    if (turn) {
      const question = questions[turn.heroId]!;
      return {
        ...(truthHero.view(question, turn, playerId, revealed) as HeroTruthView),
        text: question.text,
        turn: { number: at + 1, total: turns.length },
      };
    }
    // Everybody sees only the question about themselves.
    const own = survey && playerId !== null && Object.hasOwn(questions, playerId) ? questions[playerId]! : null;
    return {
      type: 'truthHero',
      heroId: playerId ?? '',
      hint: own?.hint ?? '',
      text: own?.text ?? '',
      entry: survey && entryOf(survey, playerId),
      options: null,
      own: null,
      mine: null,
      watching: null,
      outcome: null,
      turn: null,
      survey: survey && { heroes: isMany(data) ? MAX_HEROES : null },
    };
  },
};

type HeroTruthView = Extract<ReturnType<typeof truthHero.view>, { type: 'truthHero' }>;
