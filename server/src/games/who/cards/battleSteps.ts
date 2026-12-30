// The battles of a card, one after another: the votes, then who wrote what. The same for every card
// that ends with them (quip.ts, remix.ts); what a battle is and who wins it is in battles.ts.
import type { WhoBattle } from '@party/shared';
import { battlePoints, countVotes, isTie, knockoutOf, mayVoteFor, needsVotes, votersOf, type Battle, type Votes } from '../battles.js';
import type { Happening } from '../narrator.js';
import type { Points } from '../scoring.js';
import type { CardFacts } from '../tally.js';
import { without } from './card.js';

export interface Battles {
  /** Who is still in the room. */
  players: readonly string[];
  battles: readonly Battle[];
  /** Which of them is on; there is none if nobody has written anything. */
  at: number;
  voters: readonly string[];
  votes: Votes;
  /** The authors are shown. */
  isOver: boolean;
}

/** They still write. */
export const battlesBefore = (players: readonly string[]): Battles => ({ players, battles: [], at: 0, voters: [], votes: {}, isOver: false });

export function openBattle<Data extends Battles>(data: Data, at: number): Data {
  const battle = data.battles[at];
  const isVoted = battle !== undefined && needsVotes(battle);
  return { ...data, at, votes: {}, voters: isVoted ? votersOf(battle, data.players) : [], isOver: !isVoted };
}

export const nextBattle = <Data extends Battles>(data: Data): Data | null => (data.at + 1 < data.battles.length ? openBattle(data, data.at + 1) : null);

export const hasVoted = ({ votes }: Battles, playerId: string) => Object.hasOwn(votes, playerId);

/** `answer` is as the phone sent it: anything. null: not a vote. */
export function voteIn<Data extends Battles>(data: Data, playerId: string, answer: unknown): Data | null {
  if (!data.voters.includes(playerId) || !mayVoteFor(data.battles[data.at]!, playerId, answer)) return null;
  return { ...data, votes: { ...data.votes, [playerId]: answer } };
}

/** Their joke stays in the game. */
export function withoutPlayer<Data extends Battles>(data: Data, playerId: string): Data {
  const players = data.players.filter((id) => id !== playerId);
  // What is shown already is not taken back.
  if (data.isOver) return { ...data, players };
  return { ...data, players, voters: data.voters.filter((id) => id !== playerId), votes: without(data.votes, playerId) };
}

export function battleScore({ battles, at, votes }: Battles): Points {
  const battle = battles[at];
  return battle ? battlePoints(battle, votes) : {};
}

export function factsOfBattle({ battles, at, votes }: Battles): Record<string, CardFacts> {
  const battle = battles[at];
  if (!battle) return {};
  const [counts, knockout] = [countVotes(battle, votes), knockoutOf(battle, votes)];
  return Object.fromEntries(battle.jokes.map(({ authorId }, i) => [authorId, { laughs: counts[i]!, knockouts: knockout === i ? 1 : 0 }]));
}

export function battleHappenings({ battles, at, votes }: Battles): Happening[] {
  const battle = battles[at];
  if (!battle) return [];
  if (knockoutOf(battle, votes) !== null) return [{ event: 'quip_knockout', name: null }];
  return isTie(battle, votes) ? [{ event: 'quip_tie', name: null }] : [];
}

/** The part of a card's view that is about the battle; `text` is its task. */
export function battlePart(data: Battles, playerId: string | null, revealed: boolean): { text: string; battle: WhoBattle | null; mine: number | null } {
  const battle = data.battles[data.at];
  return {
    text: battle?.text ?? '',
    battle: battle ? battleView(battle, data, playerId, revealed) : null,
    mine: (playerId !== null && hasVoted(data, playerId) ? data.votes[playerId] : null) ?? null,
  };
}

function battleView(battle: Battle, { battles, at, voters, votes }: Battles, playerId: string | null, revealed: boolean): WhoBattle {
  const own = battle.jokes.findIndex(({ authorId }) => authorId === playerId);
  const canVote = playerId !== null && voters.includes(playerId);
  return {
    number: at + 1,
    total: battles.length,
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
