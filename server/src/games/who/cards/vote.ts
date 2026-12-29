// "Who of us…": everybody names a player in secret, themselves too if they like.
import { voteHappenings } from '../narrator.js';
import { POINTS, share } from '../scoring.js';
import type { TripCard } from '../plan.js';
import { without, type CardModule } from './card.js';

type VoteCard = Extract<TripCard, { type: 'vote' }>;

export interface VoteData {
  /** Who can be named: everybody who was there when the card came. */
  candidates: readonly string[];
  waitsFor: readonly string[];
  /** voter id -> whom they named. */
  votes: Readonly<Record<string, string>>;
}

const SECONDS = 25;
/** More names than this take longer to read. */
const EASY_OPTIONS = 6;
const SECONDS_PER_EXTRA = 2;

/** Player id -> how many have named them. */
function countOf(votes: VoteData['votes']): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const id of Object.values(votes)) counts[id] = (counts[id] ?? 0) + 1;
  return counts;
}

export const vote: CardModule<VoteCard, VoteData> = {
  type: 'vote',
  hasHero: false,
  begin: (_card, _heroId, playerIds) => ({ candidates: playerIds, waitsFor: playerIds, votes: {} }),
  seconds: ({ candidates }) => SECONDS + Math.max(0, candidates.length - EASY_OPTIONS) * SECONDS_PER_EXTRA,
  waitsFor: (data) => data.waitsFor,
  hasAnswered: ({ votes }, playerId) => Object.hasOwn(votes, playerId),
  cannotDoWithout: () => null,
  submit(data, playerId, answer) {
    if (typeof answer !== 'string' || !data.candidates.includes(answer)) return null;
    return { ...data, votes: { ...data.votes, [playerId]: answer } };
  },
  // They can still be named: the question was about them too.
  playerLeft: (data, playerId) => ({
    ...data,
    waitsFor: data.waitsFor.filter((id) => id !== playerId),
    votes: without(data.votes, playerId),
  }),
  leaders({ votes }) {
    const counts = Object.entries(countOf(votes));
    const most = Math.max(0, ...counts.map(([, count]) => count));
    return counts.filter(([, count]) => count === most).map(([id]) => id);
  },
  /** For how many of the others have named the same player. */
  score({ votes }) {
    const voters = Object.keys(votes).length;
    const counts = countOf(votes);
    return Object.fromEntries(Object.entries(votes).map(([id, named]) => [id, share(POINTS.vote, counts[named]! - 1, voters - 1)]));
  },
  facts({ candidates, votes }) {
    const counts = countOf(votes);
    const others = Math.max(0, Object.keys(votes).length - 1);
    return Object.fromEntries(
      candidates.map((id) => {
        const mine = votes[id];
        const voted = mine === undefined ? {} : { others, agreed: counts[mine]! - 1, self: mine === id ? 1 : 0 };
        return [id, { named: counts[id] ?? 0, ...voted }];
      }),
    );
  },
  matched({ votes }) {
    const named = Object.values(votes);
    return named.length > 1 && new Set(named).size === 1;
  },
  happenings: ({ votes }, nameOf, anonymous) => voteHappenings(votes, nameOf, anonymous),
  view: (_card, { candidates, votes }, playerId, revealed) => ({
    type: 'vote',
    candidates: [...candidates],
    mine: (playerId !== null && votes[playerId]) || null,
    counts: revealed ? countOf(votes) : null,
    votes: revealed ? { ...votes } : null,
  }),
};
