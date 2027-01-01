// The other final, "pass it on": everybody takes a selfie, then the portraits go round and everybody draws on
// another one each time: a hat, a pet, a background. Then a vote for the best hat, the best pet, the best
// background. Whose portrait it is everybody sees; who has drawn on it is a secret till the reveal.
import { WHO_NO_PHOTO, WHO_PASSES, type Drawing, type WhoLength } from '@party/shared';
import { artistsOf, drawingEntryOf, drawingsOf, isDrawn, newSketching, saveSketch, sendDrawing, withoutArtist, type Sketching } from '../drawing.js';
import { passPoints } from '../scoring.js';
import { without, type CardModule, type Portrait } from './card.js';

const SECONDS = { photo: 45, drawing: 30, voting: 20 };
/** More portraits than this take longer to look at. */
const EASY_PORTRAITS = 6;
const SECONDS_PER_EXTRA = 2;
const PASSES = WHO_PASSES.length;

/** The card as it is dealt: everything random about it is decided already. */
export interface PassCard {
  type: 'passItOn';
  id: string;
  /** Points depend on it. */
  length: WhoLength;
  /** The players as they sit in the circle. */
  circle: readonly string[];
  /** For each pass: whose portrait one gets, so many seats away. Secret, or everybody could count who has drawn what. */
  shifts: readonly number[];
  /** The ids of the drawings begin with it. */
  seed: string;
}

interface Layer {
  id: string;
  /** Whose portrait it is on. */
  ownerId: string;
  authorId: string;
  drawing: Drawing;
}

export interface PassData {
  card: Pick<PassCard, 'length' | 'circle' | 'shifts' | 'seed'>;
  /** Who was here at the beginning: the order of the portraits on the screens. It has nothing to do with the circle. */
  owners: readonly string[];
  /** Who is still in the room. */
  players: readonly string[];
  stage: 'photo' | 'drawing' | 'voting';
  /** Which of WHO_PASSES is drawn or voted for; PASSES: there is nothing (more) to vote for. */
  pass: number;
  /** Player id -> their photo; null: they play without one. Not there: nobody knows yet, or they have left. */
  taken: Readonly<Record<string, string | null>>;
  sketching: Sketching;
  /** By the pass. */
  layers: readonly (readonly Layer[])[];
  voters: readonly string[];
  /** Voter id -> the number of the portrait, among those with a drawing of this pass. */
  votes: Readonly<Record<string, number>>;
  isOver: boolean;
}

/** Whose portrait this player draws on now. */
function ownerFor({ card: { circle, shifts }, pass }: PassData, artistId: string): string | null {
  const seat = circle.indexOf(artistId);
  return seat === -1 ? null : circle[(seat + shifts[pass]!) % circle.length]!;
}

const layersOf = ({ layers }: PassData, ownerId: string): Layer[] => layers.flat().filter((layer) => layer.ownerId === ownerId);
const portraitOf = (data: PassData, ownerId: string): Portrait => ({
  ownerId, photo: data.taken[ownerId] ?? null, drawings: layersOf(data, ownerId).map(({ id, drawing }) => ({ id, drawing })),
});
const seen = ({ ownerId, photo, drawings }: Portrait) => ({ ownerId, photo, drawings: drawings.map(({ id }) => id) });

/** What the players choose from now. */
const optionsOf = ({ layers, pass, stage }: PassData): readonly Layer[] => (stage === 'voting' ? (layers[pass] ?? []) : []);
const countsOf = (data: PassData) => optionsOf(data).map((_, i) => Object.values(data.votes).filter((option) => option === i).length);

const openPass = (data: PassData, pass: number): PassData => ({ ...data, stage: 'drawing', pass, sketching: newSketching(data.players) });

/** From this pass on, the first with something to choose from: one drawing is not enough. */
function openVote(data: PassData, from: number): PassData {
  const next = data.layers.findIndex((layers, i) => i >= from && layers.length > 1);
  const pass = next === -1 ? PASSES : next;
  return { ...data, stage: 'voting', pass, sketching: newSketching([]), voters: next === -1 ? [] : data.players, votes: {}, isOver: next === -1 };
}

export const passItOn: CardModule<PassCard, PassData> = {
  type: 'passItOn',
  hasHero: false,
  withoutJokers: true,
  maySwap: () => false,
  // It has no question to remember.
  shownIds: () => [],
  begin: ({ length, circle, shifts, seed }, _heroId, players) => ({
    card: { length, circle, shifts, seed }, owners: players, players, stage: 'photo', pass: 0, taken: {}, sketching: newSketching([]), layers: [], voters: [], votes: {}, isOver: false,
  }),
  seconds: (data) => SECONDS[data.stage] + Math.max(0, optionsOf(data).length - EASY_PORTRAITS) * SECONDS_PER_EXTRA,
  waitsFor: ({ stage, players, sketching, voters }) => (stage === 'photo' ? players : stage === 'drawing' ? artistsOf(sketching) : voters),
  hasAnswered({ stage, taken, sketching, votes }, playerId) {
    return stage === 'drawing' ? isDrawn(sketching, playerId) : Object.hasOwn(stage === 'photo' ? taken : votes, playerId);
  },
  // The camera is another app: meanwhile the phone may lose its connection.
  isAway: ({ stage }) => stage === 'photo',
  cannotDoWithout: () => null,
  submit(data, playerId, answer) {
    const { stage, players, taken, sketching, voters, votes } = data;
    if (stage === 'photo') return answer === WHO_NO_PHOTO && players.includes(playerId) ? { ...data, taken: { ...taken, [playerId]: null } } : null;
    if (stage === 'drawing') {
      const sent = sendDrawing(sketching, playerId, answer);
      return sent && { ...data, sketching: sent };
    }
    const chosen = typeof answer === 'number' ? optionsOf(data)[answer] : undefined;
    if (!chosen || !voters.includes(playerId) || chosen.authorId === playerId) return null;
    return { ...data, votes: { ...votes, [playerId]: answer as number } };
  },
  draft(data, playerId, drawing) {
    const sketching = data.stage === 'drawing' ? saveSketch(data.sketching, playerId, drawing) : null;
    return sketching && { ...data, sketching };
  },
  takePhoto: (data, playerId, photoId) =>
    data.stage === 'photo' && data.players.includes(playerId) ? { ...data, taken: { ...data.taken, [playerId]: photoId } } : null,
  photos: ({ taken }) => Object.values(taken).filter((photo) => photo !== null),
  /** While they draw, only to whoever has this portrait now. */
  drawing(data, id, playerId) {
    const layer = data.layers.flat().find((one) => one.id === id);
    const maySee = data.stage === 'voting' || (data.stage === 'drawing' && layer?.ownerId === ownerFor(data, playerId));
    return layer && maySee ? layer.drawing : null;
  },
  endStep(data) {
    const { stage, pass, card, owners, sketching } = data;
    if (stage === 'photo') return openPass(data, 0);
    if (stage === 'voting') return { ...data, isOver: true };
    const drawn = Object.entries(drawingsOf(sketching)).map(([authorId, drawing]) => ({ ownerId: ownerFor(data, authorId)!, authorId, drawing }));
    const layers = owners.flatMap((ownerId, i) => drawn.filter((one) => one.ownerId === ownerId).map((one) => ({ id: `${card.seed}-${pass}-${i}`, ...one })));
    const next = { ...data, layers: [...data.layers, layers] };
    return pass + 1 < PASSES ? openPass(next, pass + 1) : openVote(next, 0);
  },
  isShown: ({ isOver }) => isOver,
  goOn(data) {
    const next = openVote(data, data.pass + 1);
    return next.isOver ? null : next;
  },
  /** Their photo goes with them, whatever is on the screens: then it is their animal. What they have drawn stays. */
  playerLeft(data, playerId) {
    const next = { ...data, players: data.players.filter((id) => id !== playerId), taken: without(data.taken, playerId) };
    // What is shown already is not taken back.
    if (data.isOver) return next;
    return { ...next, sketching: withoutArtist(data.sketching, playerId), voters: data.voters.filter((id) => id !== playerId), votes: without(data.votes, playerId) };
  },
  leaders: () => [],
  score(data) {
    const counts = countsOf(data);
    const votes = Object.keys(data.votes).length;
    return Object.fromEntries(optionsOf(data).map(({ authorId }, i) => [authorId, passPoints(data.card.length, counts[i]!, votes, counts.length)]));
  },
  facts(data) {
    const counts = countsOf(data);
    return Object.fromEntries(optionsOf(data).map(({ authorId }, i) => [authorId, { laughs: counts[i]! }]));
  },
  // The narrator's lines are about jokes.
  happenings: () => [],
  keepsakes: (data) => (data.stage === 'voting' ? data.owners.map((id) => portraitOf(data, id)).filter(({ drawings }) => drawings.length > 0) : []),
  view(_card, data, playerId, revealed) {
    const { stage, pass, taken, sketching, voters, votes } = data;
    const mine = playerId === null ? undefined : taken[playerId];
    const ownerId = stage === 'drawing' && playerId !== null ? ownerFor(data, playerId) : null;
    const options = optionsOf(data);
    const own = options.findIndex(({ authorId }) => authorId === playerId);
    return {
      type: 'passItOn',
      stage,
      pass: stage === 'photo' ? null : (WHO_PASSES[pass] ?? null),
      // Only your own: the others' photos come with the portraits.
      selfie: stage === 'photo' ? { photo: mine ?? null, skipped: mine === null } : null,
      // Only the one you draw on, or everybody would know who draws on which.
      portrait: ownerId === null ? null : seen(portraitOf(data, ownerId)),
      entry: stage === 'drawing' ? drawingEntryOf(sketching, playerId) : null,
      portraits: stage === 'voting' ? options.map((layer) => seen(portraitOf(data, layer.ownerId))) : null,
      own: own === -1 ? null : own,
      canVote: playerId !== null && voters.includes(playerId),
      mine: (playerId === null ? null : votes[playerId]) ?? null,
      outcome: revealed && options.length > 0 ? { authors: options.map(({ authorId }) => authorId), counts: countsOf(data), votes: { ...votes } } : null,
    };
  },
};
