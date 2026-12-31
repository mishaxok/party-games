// "Make this face": a situation, everybody takes a selfie with the face for it, then one vote for the
// best. The card knows only the ids of the photos; the core keeps the pictures (photos/store.ts).
import { WHO_NO_PHOTO } from '@party/shared';
import { photoPoints } from '../scoring.js';
import { without, type CardModule } from './card.js';

const SECONDS = { photo: 60, voting: 30 };

/** The card as it is dealt. */
export interface MimicCard {
  type: 'mimic';
  id: string;
  /** Of its situation. */
  ids: readonly string[];
  emoji: string;
  text: string;
}

export interface MimicData {
  /** Who is still in the room. */
  players: readonly string[];
  /** Player id -> their photo; null: they play without one. Not there: nobody knows yet. */
  taken: Readonly<Record<string, string | null>>;
  /** null: the photos are being taken. `photo` is null once its author has left. */
  pictures: readonly { authorId: string; photo: string | null }[] | null;
  voters: readonly string[];
  /** Voter id -> whose photo. */
  votes: Readonly<Record<string, string>>;
  isOver: boolean;
}

const countOf = ({ votes }: MimicData, authorId: string) => Object.values(votes).filter((id) => id === authorId).length;

/** One photo is nothing to choose from. */
function openVoting(data: MimicData, pictures: NonNullable<MimicData['pictures']>): MimicData {
  const voters = pictures.length > 1 ? data.players : [];
  return { ...data, pictures, voters, isOver: voters.length === 0 };
}

export const mimic: CardModule<MimicCard, MimicData> = {
  type: 'mimic',
  hasHero: false,
  withoutJokers: true,
  maySwap: () => false,
  begin: (_card, _heroId, players) => ({ players, taken: {}, pictures: null, voters: [], votes: {}, isOver: false }),
  seconds: ({ pictures }) => (pictures ? SECONDS.voting : SECONDS.photo),
  waitsFor: ({ pictures, players, voters }) => (pictures ? voters : players),
  hasAnswered: ({ pictures, taken, votes }, playerId) => Object.hasOwn(pictures ? votes : taken, playerId),
  // The camera is another app: meanwhile the phone may lose its connection.
  isAway: ({ pictures }) => pictures === null,
  cannotDoWithout: () => null,
  submit(data, playerId, answer) {
    const { pictures, players, voters, votes, taken } = data;
    if (!pictures) return answer === WHO_NO_PHOTO && players.includes(playerId) ? { ...data, taken: { ...taken, [playerId]: null } } : null;
    if (!voters.includes(playerId) || answer === playerId) return null;
    const picture = pictures.find(({ authorId }) => authorId === answer);
    return picture ? { ...data, votes: { ...votes, [playerId]: picture.authorId } } : null;
  },
  takePhoto: (data, playerId, photoId) =>
    data.pictures === null && data.players.includes(playerId) ? { ...data, taken: { ...data.taken, [playerId]: photoId } } : null,
  photos: ({ pictures, taken }) => (pictures ? pictures.map(({ photo }) => photo) : Object.values(taken)).filter((photo) => photo !== null),
  endStep(data) {
    if (data.pictures) return { ...data, isOver: true };
    // In the order of the players, not of the photos: nothing is told by it.
    const pictures = data.players.flatMap((authorId) => {
      const photo = data.taken[authorId];
      return photo ? [{ authorId, photo }] : [];
    });
    return openVoting({ ...data, taken: {} }, pictures);
  },
  isShown: ({ isOver }) => isOver,
  /** Their photo goes with them, whatever is on the screens. */
  playerLeft(data, playerId) {
    const { pictures, taken, voters, votes } = data;
    const players = data.players.filter((id) => id !== playerId);
    // What is shown already is not taken back, except for the photo.
    if (data.isOver) {
      return { ...data, players, pictures: pictures && pictures.map((picture) => (picture.authorId === playerId ? { ...picture, photo: null } : picture)) };
    }
    if (!pictures) return { ...data, players, taken: without(taken, playerId) };
    const left = pictures.filter(({ authorId }) => authorId !== playerId);
    // Whoever has voted for it chooses again.
    const kept = Object.entries(votes).filter(([voter, author]) => voter !== playerId && author !== playerId);
    return { ...data, players, pictures: left, voters: left.length > 1 ? voters.filter((id) => id !== playerId) : [], votes: left.length > 1 ? Object.fromEntries(kept) : {} };
  },
  leaders: () => [],
  score(data) {
    const { pictures, votes } = data;
    if (!pictures || pictures.length < 2) return {};
    return Object.fromEntries(pictures.map(({ authorId }) => [authorId, photoPoints(countOf(data, authorId), Object.keys(votes).length, pictures.length)]));
  },
  facts: (data) => Object.fromEntries((data.pictures ?? []).map(({ authorId }) => [authorId, { laughs: countOf(data, authorId) }])),
  // The narrator's lines are about jokes.
  happenings: () => [],
  view({ emoji }, data, playerId, revealed) {
    const { pictures, taken, voters, votes } = data;
    const mine = playerId === null ? undefined : taken[playerId];
    return {
      type: 'mimic',
      emoji,
      // Only your own: the others' photos are for the vote.
      entry: pictures ? null : { photo: mine ?? null, skipped: mine === null },
      pictures: pictures && pictures.map((picture) => ({ ...picture })),
      canVote: playerId !== null && voters.includes(playerId),
      mine: (playerId === null ? null : votes[playerId]) ?? null,
      outcome: revealed && pictures
        ? { counts: Object.fromEntries(pictures.map(({ authorId }) => [authorId, countOf(data, authorId)])), voted: pictures.length > 1, votes: { ...votes } }
        : null,
    };
  },
};
