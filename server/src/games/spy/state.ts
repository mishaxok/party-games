// What "Spy" keeps in a room (`room.game`). Secret: what a player may see of it is in view.ts.
import type { FeedEntry, RoundOutcome, RoundResult, RoomSettings, SpyDifficulty, SpyMode } from '@party/shared';
import type { GameSlot, Room } from '../../core/rooms.js';
import type { LocalText } from '../../localText.js';
import type { LocationSet, SpyCatalog, WordSet } from './content.js';

/** One question: who asked whom, and when (server time, ms). Kept for the statistics (stage 7). */
export interface Turn {
  askerId: string;
  targetId: string;
  at: number;
}

/** A round in progress. Secret: never sent to clients as a whole. */
export interface Round {
  /** Server time (ms since epoch) when the round started. */
  startedAt: number;
  /** Server time (ms since epoch) when the time runs out. */
  endsAt: number;
  durationMs: number;
  firstAskerId: string;
  /** Whose turn it is to ask now. */
  askerId: string;
  /** Who asked the current asker (they can't be asked right back); null at the start. */
  askedById: string | null;
  /** Live mode: whom the asker has chosen and is asking now; null while they choose. */
  askingId: string | null;
  /** Every question of the round, in order. */
  turns: Turn[];
  /** Online mode: questions and answers are written in the game. */
  online: boolean;
  /** Online mode: the texts. Only in memory, only during the round. */
  feed: FeedEntry[];
  /** Online mode: who has to answer the last question, or null. */
  waitingForId: string | null;
  /** Online mode: when each player last sent a message (server time, ms), for the rate limit. */
  lastMessageAt: Record<string, number>;
  mode: SpyMode;
  difficulty: SpyDifficulty;
  /** The location, or the word in words mode. */
  location: LocalText;
  /** Its category (`## category` or the pack's title): the spy sees it if spyHint says so. */
  category: LocalText;
  spyId: string;
  /**
   * Everyone dealt in, by player id: names stay known for the statistics even after a player
   * leaves mid-round (nobody joins during a round).
   */
  names: Record<string, string>;
  /** The packs the round was dealt from (id and title), for the statistics. */
  packs: { id: string; title: string }[];
  /** Role of every non-spy player, by player id (none in words mode). */
  roles: Record<string, LocalText>;
  /** Every location (or word) of the chosen sets, each once: the spy's list, if spyHint shows it. */
  choices: LocalText[];
  /** voter id -> suspect id. */
  votes: Record<string, string>;
  /** The spy is voted out and may name the secret until then (server time, ms); null before that. */
  lastChance: { endsAt: number } | null;
}

/** Results before they are put into a player's language. */
export type StoredResult = Omit<RoundResult, 'location' | 'outcome'> & {
  location: LocalText;
  outcome:
    | Exclude<RoundOutcome, { guess: string | null }>
    | { kind: 'spy-caught'; guess: LocalText | null }
    | { kind: 'spy-guessed'; guess: LocalText; lastChance: boolean }
    | { kind: 'spy-missed'; guess: LocalText };
};

export interface SpyMemory {
  /** Rounds started in this room so far. */
  roundNumber: number;
  /** The host's own packs brought into this room: copies, so later edits of a pack don't reach it. */
  customSets: LocationSet[];
  customWordSets: WordSet[];
}

/** A round being played, or the results of the last one. */
export type SpyState = { phase: 'playing'; round: Round } | { phase: 'results'; result: StoredResult };

export type SpySlot = GameSlot<RoomSettings, SpyMemory, SpyState>;
export type SpyRoom = Room<SpySlot>;

/** "Spy" in a room that has just opened. */
export function newSpySlot(
  settings: RoomSettings,
  customSets: LocationSet[] = [],
  customWordSets: WordSet[] = [],
): SpySlot {
  return { settings, memory: { roundNumber: 0, customSets, customWordSets }, state: null };
}

/** The round being played, or null. */
export function roundOf({ state }: SpySlot): Round | null {
  return state?.phase === 'playing' ? state.round : null;
}

/** The results on the screen, or null. */
export function resultOf({ state }: SpySlot): StoredResult | null {
  return state?.phase === 'results' ? state.result : null;
}

export function withRound(slot: SpySlot, round: Round): SpySlot {
  return { ...slot, state: { phase: 'playing', round } };
}

/** Everything this room can play: the built-in sets, then its own packs. */
export function roomCatalog({ memory }: SpySlot, catalog: SpyCatalog): SpyCatalog {
  return {
    sets: [...catalog.sets, ...memory.customSets],
    wordSets: [...catalog.wordSets, ...memory.customWordSets],
  };
}
