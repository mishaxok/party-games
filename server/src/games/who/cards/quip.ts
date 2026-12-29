// "The funniest of all": everybody finishes a joke, two get the same task without knowing it; then
// the battles, one after another: the votes and who wrote what.
import type { WhoQuipCard } from '@party/shared';
import { battleOf, battlePoints, countVotes, isTie, knockoutOf, mayVoteFor, needsVotes, votersOf, type Battle, type Task, type Votes } from '../battles.js';
import type { Happening } from '../narrator.js';
import { closeWriting, entryOf, isReady, newWriting, saveDraft, sendTexts, textsSent, withoutWriter, writersOf, type Writing } from '../writing.js';
import { without, type CardModule } from './card.js';

/** How much everybody writes, how long they have for it, and how long the others have to vote. */
const FORMATS = {
  /** On a trip: one joke. */
  single: { fields: 1, writing: 60, voting: 20 },
  /** A round of the evening of jokes: two tasks, a joke for each. */
  double: { fields: 2, writing: 80, voting: 20 },
  /** Its final: one task, three answers. */
  triple: { fields: 3, writing: 100, voting: 30 },
} as const;
export type QuipFormat = keyof typeof FORMATS;

/** The card as it is dealt: a task for every battle, the names are in the texts already. */
export interface QuipCard {
  type: 'quip';
  format: QuipFormat;
  /** Of its first task. */
  id: string;
  /** Of all the tasks. */
  ids: readonly string[];
  tasks: readonly Task[];
}

export interface QuipData {
  format: QuipFormat;
  tasks: readonly Task[];
  /** Who is still in the room. */
  players: readonly string[];
  /** null: the jokes are written, the battles go on. */
  writing: Writing | null;
  battles: readonly Battle[];
  /** Which of them is on; there is none if nobody has written anything. */
  at: number;
  voters: readonly string[];
  votes: Votes;
  /** The authors are shown. */
  isOver: boolean;
}

export const MAX_QUIP_LENGTH = 60;

function openBattle(data: QuipData, at: number): QuipData {
  const battle = data.battles[at];
  const isVoted = battle !== undefined && needsVotes(battle);
  return { ...data, at, votes: {}, voters: isVoted ? votersOf(battle, data.players) : [], isOver: !isVoted };
}

const tasksOf = ({ tasks }: Pick<QuipData, 'tasks'>, playerId: string | null) => tasks.filter(({ authors }) => playerId !== null && authors.includes(playerId));

/** Three answers are one joke of three lines (a player can't write a line break); else a text for each task. */
function jokeFor(data: QuipData, task: Task, playerId: string, texts: readonly string[]): string {
  if (data.format === 'triple') return texts.filter((text) => text !== '').join('\n');
  return texts[tasksOf(data, playerId).indexOf(task)] ?? '';
}

const hasVoted = ({ votes }: QuipData, playerId: string) => Object.hasOwn(votes, playerId);

export const quip: CardModule<QuipCard, QuipData> = {
  type: 'quip',
  hasHero: false,
  withoutJokers: true,
  maySwap: () => false,
  begin: ({ format, tasks }, _heroId, playerIds) => ({
    format, tasks, players: playerIds, writing: newWriting(playerIds, MAX_QUIP_LENGTH, FORMATS[format].fields), battles: [], at: 0, voters: [], votes: {}, isOver: false,
  }),
  seconds: ({ format, writing }) => (writing ? FORMATS[format].writing : FORMATS[format].voting),
  waitsFor: ({ writing, voters }) => (writing ? writersOf(writing) : voters),
  hasAnswered: (data, playerId) => (data.writing ? isReady(data.writing, playerId) : hasVoted(data, playerId)),
  cannotDoWithout: () => null,
  submit(data, playerId, answer) {
    if (data.writing) {
      const writing = sendTexts(data.writing, playerId, answer);
      return writing && { ...data, writing };
    }
    if (!data.voters.includes(playerId) || !mayVoteFor(data.battles[data.at]!, playerId, answer)) return null;
    return { ...data, votes: { ...data.votes, [playerId]: answer } };
  },
  draft(data, playerId, texts) {
    const writing = data.writing && saveDraft(data.writing, playerId, texts);
    return writing && { ...data, writing };
  },
  endStep(data) {
    if (!data.writing) return { ...data, isOver: true };
    const written = Object.entries(textsSent(closeWriting(data.writing)));
    const battles = data.tasks.flatMap((task) => {
      const jokes = written.map(([id, texts]) => [id, jokeFor(data, task, id, texts)]);
      return battleOf(task, Object.fromEntries(jokes)) ?? [];
    });
    return openBattle({ ...data, writing: null, battles }, 0);
  },
  isShown: ({ isOver }) => isOver,
  goOn: (data) => (data.at + 1 < data.battles.length ? openBattle(data, data.at + 1) : null),
  /** Their joke stays in the game. */
  playerLeft(data, playerId) {
    const players = data.players.filter((id) => id !== playerId);
    const writing = data.writing && withoutWriter(data.writing, playerId);
    // What is shown already is not taken back.
    if (data.isOver) return { ...data, players };
    return { ...data, players, writing, voters: data.voters.filter((id) => id !== playerId), votes: without(data.votes, playerId) };
  },
  leaders: () => [],
  score({ battles, at, votes }) {
    const battle = battles[at];
    return battle ? battlePoints(battle, votes) : {};
  },
  facts({ battles, at, votes }) {
    const battle = battles[at];
    if (!battle) return {};
    const [counts, knockout] = [countVotes(battle, votes), knockoutOf(battle, votes)];
    return Object.fromEntries(battle.jokes.map(({ authorId, text }, i) => {
      const lines = text.split('\n');
      return [authorId, { laughs: counts[i]!, knockouts: knockout === i ? 1 : 0, texts: lines.length, letters: lines.join('').length }];
    }));
  },
  happenings({ battles, at, votes }): Happening[] {
    const battle = battles[at];
    if (!battle) return [];
    if (knockoutOf(battle, votes) !== null) return [{ event: 'quip_knockout', name: null }];
    return isTie(battle, votes) ? [{ event: 'quip_tie', name: null }] : [];
  },
  view(_card, data, playerId, revealed) {
    const { writing, battles, at, voters, votes } = data;
    if (writing) {
      const own = tasksOf(data, playerId).map(({ text }) => text);
      const isOne = own.length === 1;
      return { type: 'quip', text: isOne ? own[0]! : '', ownTasks: isOne ? null : own, entry: entryOf(writing, playerId), battle: null, mine: null };
    }
    const battle = battles[at];
    return {
      type: 'quip',
      text: battle?.text ?? '',
      ownTasks: null,
      entry: null,
      battle: battle ? battleView(battle, { number: at + 1, total: battles.length }, voters, votes, playerId, revealed) : null,
      mine: (playerId !== null && hasVoted(data, playerId) ? votes[playerId] : null) ?? null,
    };
  },
};

function battleView(
  battle: Battle,
  place: { number: number; total: number },
  voters: readonly string[],
  votes: Votes,
  playerId: string | null,
  revealed: boolean,
): WhoQuipCard['battle'] {
  const own = battle.jokes.findIndex(({ authorId }) => authorId === playerId);
  const canVote = playerId !== null && voters.includes(playerId);
  return {
    ...place,
    jokes: battle.jokes.map(({ text }) => text),
    own: own === -1 ? null : own,
    canVote,
    // The authors who don't vote may watch the votes come in: they can't tell anybody by voting.
    counts: revealed || (own !== -1 && !canVote) ? countVotes(battle, votes) : null,
    outcome: revealed
      ? {
          authors: battle.jokes.map(({ authorId }) => authorId),
          same: battle.jokes.map(({ same }) => same),
          voted: needsVotes(battle),
          knockout: knockoutOf(battle, votes),
          votes: { ...votes },
        }
      : null,
  };
}
