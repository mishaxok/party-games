// What the game keeps in a room (`room.game`). Secret: what a player may see of it is in view.ts.
import type { WhoMatches, WhoProgram, WhoSettings, WhoStepKind, WhoTableRow, WhoTitle } from '@party/shared';
import type { Portrait } from './cards/card.js';
import type { GameSlot } from '../../core/rooms.js';
import type { Knowing } from './knowing.js';
import type { Points } from './scoring.js';
import type { OwnPack } from './ownPacks.js';
import type { TripCard, TripCardType } from './plan.js';
import type { Answering, Places, Tallies } from './tally.js';

export interface PlannedStop {
  id: string;
  cards: { type: TripCardType; id: string }[];
}

export interface Step {
  id: string;
  kind: WhoStepKind;
  /** Server time, ms, like every time here. */
  startedAt: number;
  /** null: only "Next" ends it. */
  endsAt: number | null;
}

/** The card on the screens. */
export interface CurrentCard {
  card: TripCard;
  /** Whom it is about, or who chooses what it will be about. */
  heroId: string | null;
  /** The card's module (cards/) alone knows what is in it. */
  data: unknown;
  shownAt: number;
  /** It came instead of another one. */
  swapped: boolean;
  /** The hero gave no answer: it does not count. */
  cancelled: boolean;
  /** Who has put a joker on it. */
  jokers: string[];
  /** On the reveal: what it has brought. */
  points: Points | null;
  /** By player: when they answered and how often they changed it. */
  answering: Readonly<Record<string, Answering>>;
}

/** A trip being played. */
export interface Trip {
  program: WhoProgram;
  plan: PlannedStop[];
  /** `card`: its index at the stop; -1 on the intro, the number of cards on the table. */
  position: { stop: number; card: number };
  step: Step;
  stepCount: number;
  intro: string;
  current: CurrentCard | null;
  /** Everybody who set off, by id: a name is needed even after the player has left. */
  names: Record<string, string>;
  /** Cards shown on this trip, the replaced ones too. */
  shown: string[];
  /** How many times each player has been the hero (cancelled cards don't count). */
  heroCounts: Record<string, number>;
  lastHero: string | null;
  /** Whom the first vote of a stop has chosen: the next intro may speak of them. */
  lastWinner: string | null;
  /** Who has asked for another question already. Never sent. */
  swappedBy: string[];
  cardsPlayed: number;
  /** Decided at the start: whoever has voted was promised it. */
  anonymous: boolean;
  /** Points of the trip, and those of this stop. Whoever has left stays in them, not in the table. */
  scores: Points;
  stopScores: Points;
  /** "In sync": what has matched on the trip and at this stop. A card counts when its reveal is over: till then the two may agree that they mean the same. */
  matches: WhoMatches;
  stopMatches: WhoMatches;
  /** Jokers spent, by player. */
  jokersUsed: Points;
  /** For the titles. */
  tallies: Tallies;
  places: Places;
  /** For the statistics of a company; stays empty if the votes are secret. Never sent. */
  knowing: readonly Knowing[];
  /** What the narrator says on this step; null: nothing. */
  line: string | null;
  /** Lines said on this trip, before the names were put in. */
  said: string[];
  /** The narrator has spoken of the last place / on this stop of the one who is still thinking. */
  lastPlaceSaid: boolean;
  waitingSaid: boolean;
  /** Since when fewer players are here than the game needs. */
  fewSince: number | null;
  /** The last moment the rules have looked at: a deadline is always after it. */
  at: number;
}

export interface Finished {
  program: WhoProgram;
  early: boolean;
  stops: number;
  cards: number;
  table: WhoTableRow[];
  titles: Record<string, WhoTitle>;
  matches: WhoMatches | null;
  /** What the final has left: its photos and drawings are kept with the results. */
  portraits: readonly Portrait[];
  line: string | null;
}

export interface WhoMemory {
  /** Trips started in this room so far. */
  tripNumber: number;
  /** Ids of what has been shown here, the most recent last: cards and stops. */
  seenCards: string[];
  seenStops: string[];
  /** Copies of the hosts' own packs: a change of the pack doesn't touch the room. */
  packs: readonly OwnPack[];
  /** 18+: who has agreed (player ids). Never sent, only how many. */
  adults: string[];
  /** Player id -> an index in WHO_AVATARS. */
  avatars: Readonly<Record<string, number>>;
}

export type WhoState = { phase: 'playing'; trip: Trip } | { phase: 'results'; finished: Finished };
export type WhoSlot = GameSlot<WhoSettings, WhoMemory, WhoState>;

export function newWhoSlot(settings: WhoSettings, packs: readonly OwnPack[] = []): WhoSlot {
  return { settings, memory: { tripNumber: 0, seenCards: [], seenStops: [], packs, adults: [], avatars: {} }, state: null };
}

/** The trip being played, or null. */
export function tripOf({ state }: WhoSlot): Trip | null {
  return state?.phase === 'playing' ? state.trip : null;
}
