// "Finish the friend": the hero takes a selfie, everybody draws on it in secret, then one vote for the
// best drawing. Without a selfie they draw on the hero's animal. The card knows only the id of the photo.
import { WHO_NO_PHOTO, type Drawing } from '@party/shared';
import { drawingEntryOf, drawingsOf, isDrawn, newSketching, saveSketch, sendDrawing, withoutArtist, type Sketching } from '../drawing.js';
import { photoPoints } from '../scoring.js';
import { without, type CardModule } from './card.js';

const SECONDS = { photo: 45, drawing: 90, voting: 30 };
/** More drawings than this take longer to look at. */
const EASY_DRAWINGS = 6;
const SECONDS_PER_EXTRA = 2;

/** The card as it is dealt. */
export interface DoodleCard {
  type: 'doodle';
  id: string;
  /** Of its topic. */
  ids: readonly string[];
  /** With {hero}. */
  text: string;
  /** In what order the drawings come: not that of the players, which would name the authors. */
  places: readonly string[];
  /** The ids of the drawings begin with it: no two cards have the same. */
  seed: string;
}

interface Doodle {
  id: string;
  authorId: string;
  drawing: Drawing;
}

export interface DoodleData {
  card: Pick<DoodleCard, 'places' | 'seed'>;
  heroId: string;
  /** Who is still in the room. */
  players: readonly string[];
  stage: 'photo' | 'drawing' | 'voting';
  /** Of the hero; null: not yet, or there is none. */
  photo: string | null;
  /** The hero goes on without a photo. */
  skipped: boolean;
  sketching: Sketching;
  drawings: readonly Doodle[];
  voters: readonly string[];
  /** Voter id -> the number of the drawing. */
  votes: Readonly<Record<string, number>>;
  isOver: boolean;
}

const countsOf = ({ drawings, votes }: DoodleData) => drawings.map((_, i) => Object.values(votes).filter((option) => option === i).length);

export const doodle: CardModule<DoodleCard, DoodleData> = {
  type: 'doodle',
  hasHero: true,
  withoutJokers: true,
  maySwap: () => false,
  begin: (card, heroId, players) => ({
    card, heroId: heroId!, players, stage: 'photo', photo: null, skipped: false, sketching: newSketching([]), drawings: [], voters: [], votes: {}, isOver: false,
  }),
  seconds: ({ stage, drawings }) => SECONDS[stage] + (stage === 'voting' ? Math.max(0, drawings.length - EASY_DRAWINGS) * SECONDS_PER_EXTRA : 0),
  waitsFor({ stage, heroId, players, voters }) {
    if (stage === 'photo') return players.includes(heroId) ? [heroId] : [];
    return stage === 'drawing' ? players : voters;
  },
  hasAnswered({ stage, photo, skipped, sketching, votes }, playerId) {
    if (stage === 'photo') return photo !== null || skipped;
    return stage === 'drawing' ? isDrawn(sketching, playerId) : Object.hasOwn(votes, playerId);
  },
  // The camera is another app: meanwhile the phone may lose its connection.
  isAway: ({ stage }) => stage === 'photo',
  cannotDoWithout: () => null,
  submit(data, playerId, answer) {
    const { stage, heroId, sketching, drawings, voters, votes } = data;
    if (stage === 'photo') return playerId === heroId && answer === WHO_NO_PHOTO ? { ...data, skipped: true } : null;
    if (stage === 'drawing') {
      const sent = sendDrawing(sketching, playerId, answer);
      return sent && { ...data, sketching: sent };
    }
    const chosen = typeof answer === 'number' ? drawings[answer] : undefined;
    if (!chosen || !voters.includes(playerId) || chosen.authorId === playerId) return null;
    return { ...data, votes: { ...votes, [playerId]: answer as number } };
  },
  draft(data, playerId, drawing) {
    const sketching = data.stage === 'drawing' ? saveSketch(data.sketching, playerId, drawing) : null;
    return sketching && { ...data, sketching };
  },
  takePhoto: (data, playerId, photo) => (data.stage === 'photo' && playerId === data.heroId ? { ...data, photo } : null),
  photos: ({ photo }) => (photo === null ? [] : [photo]),
  drawing: ({ stage, drawings }, id) => (stage === 'voting' ? (drawings.find((one) => one.id === id)?.drawing ?? null) : null),
  endStep(data) {
    const { stage, card, players, sketching } = data;
    if (stage === 'photo') return { ...data, stage: 'drawing', sketching: newSketching(players) };
    if (stage === 'voting') return { ...data, isOver: true };
    const drawn = drawingsOf(sketching);
    const drawings = card.places
      .filter((id) => Object.hasOwn(drawn, id))
      .map((authorId, i) => ({ id: `${card.seed}-${i}`, authorId, drawing: drawn[authorId]! }));
    // One drawing is nothing to choose from.
    const voters = drawings.length > 1 ? players : [];
    return { ...data, stage: 'voting', sketching: newSketching([]), drawings, voters, isOver: voters.length === 0 };
  },
  isShown: ({ isOver }) => isOver,
  /** The hero's photo goes with them, whatever is on the screens: then it is their animal. The drawings of whoever has left stay. */
  playerLeft(data, playerId) {
    const isHero = playerId === data.heroId;
    if (isHero && data.stage === 'photo') return 'cancelled';
    const next: DoodleData = { ...data, players: data.players.filter((id) => id !== playerId), photo: isHero ? null : data.photo };
    // What is shown already is not taken back.
    if (data.isOver) return next;
    return {
      ...next,
      sketching: withoutArtist(data.sketching, playerId),
      voters: data.voters.filter((id) => id !== playerId),
      votes: without(data.votes, playerId),
    };
  },
  leaders: () => [],
  score(data) {
    const { drawings, votes } = data;
    if (drawings.length < 2) return {};
    const counts = countsOf(data);
    return Object.fromEntries(drawings.map(({ authorId }, i) => [authorId, photoPoints(counts[i]!, Object.keys(votes).length, drawings.length)]));
  },
  facts(data) {
    const counts = countsOf(data);
    return Object.fromEntries(data.drawings.map(({ authorId }, i) => [authorId, { laughs: counts[i]! }]));
  },
  // The narrator's lines are about jokes.
  happenings: () => [],
  view(_card, data, playerId, revealed) {
    const { stage, heroId, photo, sketching, drawings, voters, votes } = data;
    const own = drawings.findIndex(({ authorId }) => authorId === playerId);
    return {
      type: 'doodle',
      heroId,
      stage,
      photo,
      // Only your own: the others' drawings are for the vote.
      entry: stage === 'drawing' ? drawingEntryOf(sketching, playerId) : null,
      drawings: stage === 'voting' ? drawings.map(({ id }) => id) : null,
      own: own === -1 ? null : own,
      canVote: playerId !== null && voters.includes(playerId),
      mine: (playerId === null ? null : votes[playerId]) ?? null,
      outcome: revealed && stage === 'voting'
        ? { authors: drawings.map(({ authorId }) => authorId), counts: countsOf(data), voted: drawings.length > 1, votes: { ...votes } }
        : null,
    };
  },
};
