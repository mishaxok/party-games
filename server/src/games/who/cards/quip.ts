// "The funniest of all": everybody finishes a joke, two get the same task without knowing it; then
// the battles, one after another: the votes and who wrote what.
import type { WhoQuipCard } from '@party/shared';
import { battleOf, battlePoints, countVotes, isTie, knockoutOf, mayVoteFor, needsVotes, votersOf, type Battle, type Task, type Votes } from '../battles.js';
import type { Happening } from '../narrator.js';
import { closeWriting, entryOf, isReady, newWriting, saveDraft, sendTexts, textsSent, withoutWriter, writersOf, type Writing } from '../writing.js';
import { without, type CardModule } from './card.js';

/** The card as it is dealt: a task for every battle, the names are in the texts already. */
export interface QuipCard {
  type: 'quip';
  /** Of its first task: the one in the plan. */
  id: string;
  /** Of all the tasks. */
  ids: readonly string[];
  tasks: readonly Task[];
}

export interface QuipData {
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
const WRITING_SECONDS = 60;
const VOTING_SECONDS = 20;

function openBattle(data: QuipData, at: number): QuipData {
  const battle = data.battles[at];
  const isVoted = battle !== undefined && needsVotes(battle);
  return { ...data, at, votes: {}, voters: isVoted ? votersOf(battle, data.players) : [], isOver: !isVoted };
}

const hasVoted = ({ votes }: QuipData, playerId: string) => Object.hasOwn(votes, playerId);

export const quip: CardModule<QuipCard, QuipData> = {
  type: 'quip',
  hasHero: false,
  withoutExtras: true,
  begin: ({ tasks }, _heroId, playerIds) => ({
    tasks, players: playerIds, writing: newWriting(playerIds, MAX_QUIP_LENGTH), battles: [], at: 0, voters: [], votes: {}, isOver: false,
  }),
  seconds: ({ writing }) => (writing ? WRITING_SECONDS : VOTING_SECONDS),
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
    const written = Object.fromEntries(Object.entries(textsSent(closeWriting(data.writing))).map(([id, [joke]]) => [id, joke!]));
    const battles = data.tasks.flatMap((task) => battleOf(task, written) ?? []);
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
    return Object.fromEntries(battle.jokes.map(({ authorId }, i) => [authorId, { laughs: counts[i]!, knockouts: knockout === i ? 1 : 0 }]));
  },
  happenings({ battles, at, votes }): Happening[] {
    const battle = battles[at];
    if (!battle) return [];
    if (knockoutOf(battle, votes) !== null) return [{ event: 'quip_knockout', name: null }];
    return isTie(battle, votes) ? [{ event: 'quip_tie', name: null }] : [];
  },
  view(_card, data, playerId, revealed) {
    const { tasks, writing, battles, at, voters, votes } = data;
    if (writing) {
      const task = tasks.find(({ authors }) => playerId !== null && authors.includes(playerId));
      return { type: 'quip', text: task?.text ?? '', entry: entryOf(writing, playerId), battle: null, mine: null };
    }
    const battle = battles[at];
    return {
      type: 'quip',
      text: battle?.text ?? '',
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
