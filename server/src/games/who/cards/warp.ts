// "Stretch your face": everybody takes a selfie, pulls and squeezes it for one task, then one vote for the best.
// Without a selfie it is their animal. The card knows only the ids of the photos.
import { WHO_NO_PHOTO, type Warp } from '@party/shared';
import { photoPoints } from '../scoring.js';
import { isWarped, newWarping, saveWarp, sendWarp, warpEntryOf, warpersOf, warpsOf, withoutWarper, type Warping } from '../warping.js';
import { without, type CardModule } from './card.js';

const SECONDS = { photo: 45, warping: 60, voting: 30 };
/** More faces than this take longer to look at. */
const EASY_FACES = 6;
const SECONDS_PER_EXTRA = 2;

/** The card as it is dealt. */
export interface WarpCard {
  type: 'warp';
  id: string;
  /** Of its task. */
  ids: readonly string[];
  text: string;
  /** The ids of the warps begin with it: no two cards have the same. */
  seed: string;
}

interface Face {
  id: string;
  authorId: string;
  warp: Warp;
}

export interface WarpData {
  card: Pick<WarpCard, 'seed'>;
  /** Who is still in the room. */
  players: readonly string[];
  stage: 'photo' | 'warping' | 'voting';
  /** Player id -> their photo; null: they play without one. Not there: nobody knows yet, or they have left. */
  taken: Readonly<Record<string, string | null>>;
  warping: Warping;
  faces: readonly Face[];
  voters: readonly string[];
  /** Voter id -> whose face. */
  votes: Readonly<Record<string, string>>;
  isOver: boolean;
}

const countOf = ({ votes }: WarpData, authorId: string) => Object.values(votes).filter((id) => id === authorId).length;

export const warp: CardModule<WarpCard, WarpData> = {
  type: 'warp',
  hasHero: false,
  withoutJokers: true,
  maySwap: () => false,
  begin: ({ seed }, _heroId, players) => ({ card: { seed }, players, stage: 'photo', taken: {}, warping: newWarping([]), faces: [], voters: [], votes: {}, isOver: false }),
  seconds: ({ stage, faces }) => SECONDS[stage] + Math.max(0, faces.length - EASY_FACES) * SECONDS_PER_EXTRA,
  waitsFor: ({ stage, players, warping, voters }) => (stage === 'photo' ? players : stage === 'warping' ? warpersOf(warping) : voters),
  hasAnswered: ({ stage, taken, warping, votes }, playerId) =>
    stage === 'warping' ? isWarped(warping, playerId) : Object.hasOwn(stage === 'photo' ? taken : votes, playerId),
  // The camera is another app: meanwhile the phone may lose its connection.
  isAway: ({ stage }) => stage === 'photo',
  cannotDoWithout: () => null,
  submit(data, playerId, answer) {
    const { stage, players, taken, faces, voters, votes } = data;
    if (stage === 'photo') return answer === WHO_NO_PHOTO && players.includes(playerId) ? { ...data, taken: { ...taken, [playerId]: null } } : null;
    if (stage === 'warping') {
      const warping = sendWarp(data.warping, playerId, answer);
      return warping && { ...data, warping };
    }
    if (!voters.includes(playerId) || answer === playerId) return null;
    const face = faces.find(({ authorId }) => authorId === answer);
    return face ? { ...data, votes: { ...votes, [playerId]: face.authorId } } : null;
  },
  draft(data, playerId, value) {
    const warping = data.stage === 'warping' ? saveWarp(data.warping, playerId, value) : null;
    return warping && { ...data, warping };
  },
  takePhoto: (data, playerId, photoId) =>
    data.stage === 'photo' && data.players.includes(playerId) ? { ...data, taken: { ...data.taken, [playerId]: photoId } } : null,
  photos: ({ stage, taken, faces }) =>
    (stage === 'voting' ? faces.map(({ authorId }) => taken[authorId] ?? null) : Object.values(taken)).filter((photo) => photo !== null),
  drawing: ({ stage, faces }, id) => (stage === 'voting' ? (faces.find((face) => face.id === id)?.warp ?? null) : null),
  endStep(data) {
    const { stage, card, players, warping } = data;
    if (stage === 'photo') return { ...data, stage: 'warping', warping: newWarping(players) };
    if (stage === 'voting') return { ...data, isOver: true };
    const warps = warpsOf(warping);
    // In the order of the players: whose face it is everybody sees anyway.
    const faces = players.flatMap((authorId, i) => (Object.hasOwn(warps, authorId) ? [{ id: `${card.seed}-${i}`, authorId, warp: warps[authorId]! }] : []));
    // One face is nothing to choose from.
    const voters = faces.length > 1 ? players : [];
    return { ...data, stage: 'voting', warping: newWarping([]), faces, voters, isOver: voters.length === 0 };
  },
  isShown: ({ isOver }) => isOver,
  /** Their photo goes with them, whatever is on the screens. */
  playerLeft(data, playerId) {
    const { faces, voters, votes } = data;
    const next = { ...data, players: data.players.filter((id) => id !== playerId), taken: without(data.taken, playerId) };
    // What is shown already is not taken back, except for the photo: then it is their animal.
    if (data.isOver) return next;
    const left = faces.filter(({ authorId }) => authorId !== playerId);
    const canVote = left.length > 1;
    // Whoever has voted for it chooses again.
    const kept = Object.entries(votes).filter(([voter, author]) => voter !== playerId && author !== playerId);
    return {
      ...next,
      warping: withoutWarper(data.warping, playerId),
      faces: left,
      voters: canVote ? voters.filter((id) => id !== playerId) : [],
      votes: canVote ? Object.fromEntries(kept) : {},
    };
  },
  leaders: () => [],
  score(data) {
    const { faces, votes } = data;
    if (faces.length < 2) return {};
    return Object.fromEntries(faces.map(({ authorId }) => [authorId, photoPoints(countOf(data, authorId), Object.keys(votes).length, faces.length)]));
  },
  facts: (data) => Object.fromEntries(data.faces.map(({ authorId }) => [authorId, { laughs: countOf(data, authorId) }])),
  // The narrator's lines are about jokes.
  happenings: () => [],
  view(_card, data, playerId, revealed) {
    const { stage, taken, warping, faces, voters, votes } = data;
    const mine = playerId === null ? undefined : taken[playerId];
    return {
      type: 'warp',
      stage,
      // Only your own: the others' photos are for the vote.
      selfie: stage === 'photo' ? { photo: mine ?? null, skipped: mine === null } : null,
      photo: stage === 'warping' ? (mine ?? null) : null,
      entry: stage === 'warping' ? warpEntryOf(warping, playerId) : null,
      faces: stage === 'voting' ? faces.map(({ id, authorId }) => ({ authorId, photo: taken[authorId] ?? null, warp: id })) : null,
      canVote: playerId !== null && voters.includes(playerId),
      mine: (playerId === null ? null : votes[playerId]) ?? null,
      outcome: revealed && stage === 'voting'
        ? { counts: Object.fromEntries(faces.map(({ authorId }) => [authorId, countOf(data, authorId)])), voted: faces.length > 1, votes: { ...votes } }
        : null,
    };
  },
};
