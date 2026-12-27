// "Spy" game: constants and Socket.IO event contracts.
import { SPY, gameRoomPath, gameStatsPath } from './games.js';
import type { PackGroup } from './packLimits.js';
import type {
  EnterResult,
  RoomActionErrorCode,
  RoomClientToServerEvents,
  RoomServerToClientEvents,
  RoomViewBase,
  SetLangResultOf,
} from './room.js';

/** Socket.IO namespace of the game (same as its URL path). */
export const SPY_NAMESPACE = SPY.path;

/** URL path of a room: the invite link and the QR code lead here. */
export function spyRoomPath(code: string): string {
  return gameRoomPath(SPY, code);
}

/** The statistics page of a company (its code is the room's). */
export function spyStatsPath(code: string): string {
  return gameStatsPath(SPY, code);
}

export const MIN_PLAYERS = SPY.minPlayers;
export const MAX_PLAYERS = SPY.maxPlayers;

export const ROUND_MINUTES_OPTIONS = [6, 8, 10] as const;
export type RoundMinutes = (typeof ROUND_MINUTES_OPTIONS)[number];
export const DEFAULT_ROUND_MINUTES: RoundMinutes = 8;

/**
 * What civilians get: a location with a role in it, or just a word.
 * Either way the spy gets a hint (a list of locations, the word's category) and guesses.
 */
export const SPY_MODES = ['locations', 'words'] as const;
export type SpyMode = (typeof SPY_MODES)[number];

/** How much the spy is told (SPEC 2.2): see spyHint. */
export const SPY_DIFFICULTIES = ['easy', 'normal', 'hard'] as const;
export type SpyDifficulty = (typeof SPY_DIFFICULTIES)[number];

/** What the spy's card shows. Without the list the spy types the guess. */
export interface SpyHint {
  /** The category of the location or word: its pack's `## category`, or the pack's title. */
  category: boolean;
  /** Every location (or word) the round could be about. */
  list: boolean;
}

/**
 * The table of SPEC 2.2. Locations: easy = list + category, normal = list, hard = nothing.
 * Words: easy = category + list, normal = category, hard = nothing.
 */
export function spyHint(mode: SpyMode, difficulty: SpyDifficulty): SpyHint {
  if (difficulty === 'hard') return { category: false, list: false };
  if (difficulty === 'easy') return { category: true, list: true };
  return mode === 'words' ? { category: true, list: false } : { category: false, list: true };
}

/** Online mode: a question or an answer is at most this long (after trimming). */
export const MAX_MESSAGE_LENGTH = 200;
/** Online mode: one player sends at most one message per this many ms. */
export const MESSAGE_INTERVAL_MS = 2000;
/** Online mode: at most this many questions per round (they live in the server's memory). */
export const MAX_FEED_ENTRIES = 300;

/** What the host can change in the lobby. */
export interface RoomSettings {
  mode: SpyMode;
  difficulty: SpyDifficulty;
  /**
   * false: "Вживую", questions are asked aloud and the asker taps whom they asked.
   * true: "Онлайн", questions and answers are written in the game (game:question / game:answer).
   */
  online: boolean;
  roundMinutes: RoundMinutes;
  /**
   * Sets of each mode, chosen separately (switching the mode keeps both choices). Built-in sets
   * in catalog order, then the room's own packs in the order added. The current mode's list is
   * never empty.
   */
  locationSetIds: string[];
  wordSetIds: string[];
}

/** Players' own packs (locations and words together) the host can bring into one room. */
export const MAX_CUSTOM_SETS = 10;

/** A typed guess (no list on the spy's card): at most this many characters. */
export const MAX_GUESS_LENGTH = 60;

/** A location set as clients see it (no roles: those stay on the server). */
export interface LocationSetInfo {
  id: string;
  name: string;
  locationCount: number;
  /** Built-in sets: the heading they are listed under. */
  group?: PackGroup;
}

/** A word set as clients see it (no words: those stay on the server). */
export interface WordSetInfo {
  id: string;
  name: string;
  wordCount: number;
  /** Built-in sets: the heading they are listed under. */
  group?: PackGroup;
}

/** The secret card of one player. Only its owner ever receives it. */
export type Card =
  | { isSpy: false; mode: 'locations'; location: string; role: string }
  | { isSpy: false; mode: 'words'; word: string }
  | {
      isSpy: true;
      mode: SpyMode;
      /** The category of the location or word, if the difficulty tells it (see spyHint). */
      category: string | null;
      /**
       * Every location or word the round could be about (alphabetical), if the difficulty shows it:
       * then the spy picks the guess from it. null: the spy types the guess.
       */
      choices: string[] | null;
    };

/**
 * Online mode: one question and its answer. Lives only in the room's memory during the round:
 * never in the results, the database or the logs. Names are copied, so they survive players leaving.
 */
export interface FeedEntry {
  askerId: string;
  askerName: string;
  targetId: string;
  targetName: string;
  question: string;
  /** null while waiting for it, or for good if the player asked has left. */
  answer: string | null;
}

/** Public facts about the round in progress: the same for every player. */
export interface RoundInfo {
  /** Server time (ms since epoch) when the round's time runs out. */
  endsAt: number;
  durationMs: number;
  /** The player who asked the first question. */
  firstAskerId: string;
  /** Whose turn it is to ask now ("Сейчас спрашивает"). */
  askerId: string;
  /** Who asked the current asker: they can't be asked right back. null for the first asker. */
  askedById: string | null;
  /** Questions asked so far this round. */
  turnCount: number;
  /** Online mode: the questions and answers, oldest first (empty when playing live). */
  feed: FeedEntry[];
  /** Online mode: the player who has to answer the last question now, or null. */
  waitingForId: string | null;
  /** Current votes: voter id -> suspect id. A vote can be changed or withdrawn. */
  votes: Record<string, string>;
  /** Votes one suspect needs to end the round (more than half of the players). */
  votesNeeded: number;
}

/** How a round ended. */
export type RoundOutcome =
  /** The majority accused the spy: civilians win. */
  | { kind: 'spy-caught' }
  /** The majority accused a civilian: the spy wins. */
  | { kind: 'wrong-accusation'; accusedId: string; accusedName: string }
  /** The spy named the location (or the word): the spy wins. */
  | { kind: 'spy-guessed'; guess: string }
  /** The spy named a wrong location (or word): civilians win. */
  | { kind: 'spy-missed'; guess: string }
  /** The host ended the round with no majority: the spy got away and wins. */
  | { kind: 'no-decision' };

export type Winner = 'spy' | 'civilians';

/** What everyone sees after a round. Names are copied, so they survive players leaving. */
export interface RoundResult {
  roundNumber: number;
  winner: Winner;
  outcome: RoundOutcome;
  spyId: string;
  spyName: string;
  mode: SpyMode;
  /** The location, or the word in words mode. */
  location: string;
  /** Every player of the round, in join order, with their final vote. */
  votes: { voterId: string; voterName: string; suspectName: string | null }[];
}

/**
 * Room state as one player sees it. The server sends every player their own
 * copy: identical except for `card` and the language of the built-in locations and words.
 */
export interface RoomView extends RoomViewBase {
  settings: RoomSettings;
  /** Only while playing. */
  round: RoundInfo | null;
  /** Only on the results screen. */
  result: RoundResult | null;
  /** Your card while a round is on, otherwise null. */
  card: Card | null;
  /**
   * The host's own packs brought into this room (names and sizes only, never the contents).
   * The built-in sets come once, in EnterRoomResult.locationSets and wordSets.
   */
  customSets: LocationSetInfo[];
  customWordSets: WordSetInfo[];
}

/** The built-in sets, named in the player's language. */
export interface SpyCatalogInfo {
  locationSets: LocationSetInfo[];
  wordSets: WordSetInfo[];
}

export type EnterRoomResult = EnterResult<RoomView, SpyCatalogInfo>;

/** The built-in sets again, named in the new language. The room itself comes with 'room:state'. */
export type SetLangResult = SetLangResultOf<SpyCatalogInfo>;

/** Why a move is refused: the reasons of every game, and the Spy's own. */
export type GameErrorCode =
  | RoomActionErrorCode
  | 'NOT_SPY'
  | 'INVALID_VOTE'
  | 'INVALID_GUESS'
  /** Only the player whose turn it is passes it on. */
  | 'NOT_YOUR_TURN'
  /** Not a player of the room, yourself, or the one who just asked you. */
  | 'INVALID_TARGET'
  /** game:ask in an online room, or game:question / game:answer in a live one. */
  | 'NOT_IN_THIS_MODE'
  /** An empty or too long question or answer. */
  | 'INVALID_TEXT'
  /** The last question has no answer yet. */
  | 'AWAITING_ANSWER'
  /** Nobody asked you anything. */
  | 'NOT_ASKED'
  /** Messages too close to each other (MESSAGE_INTERVAL_MS). */
  | 'TOO_FAST'
  /** MAX_FEED_ENTRIES questions this round already. */
  | 'FEED_FULL';

export type GameActionResult = { ok: true } | { ok: false; error: GameErrorCode };

/** Events the client sends to the server: those of every room, and the moves of the Spy. */
export interface SpyClientToServerEvents extends RoomClientToServerEvents<RoomView, SpyCatalogInfo, RoomSettings, GameErrorCode> {
  /**
   * The asker says whom they asked: the turn passes to that player. Not to yourself, and not
   * right back to whoever just asked you.
   */
  'game:ask': (payload: { targetId: string }, ack: (result: GameActionResult) => void) => void;
  /** Online mode, the asker: write a question to a player (the same rules as game:ask). */
  'game:question': (
    payload: { targetId: string; text: string },
    ack: (result: GameActionResult) => void,
  ) => void;
  /** Online mode, the player asked: answer. Then it's their turn to ask. */
  'game:answer': (payload: { text: string }, ack: (result: GameActionResult) => void) => void;
  /** Vote that `suspectId` is the spy; null withdraws the vote. */
  'game:vote': (payload: { suspectId: string | null }, ack: (result: GameActionResult) => void) => void;
  /**
   * Spy only: name the location or word, one from the card's `choices` or typed if there are none.
   * Ends the round either way.
   */
  'game:guess': (payload: { guess: string }, ack: (result: GameActionResult) => void) => void;
  /** Host only: end the round without a majority (the spy wins). */
  'game:end': (ack: (result: GameActionResult) => void) => void;
}

/** Events the server sends to the client. */
export type SpyServerToClientEvents = RoomServerToClientEvents<RoomView>;
