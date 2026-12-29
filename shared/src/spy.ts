// "Spy" game: constants and Socket.IO event contracts.
import { SPY, gameRoomPath, gameStatsPath } from './games.js';
import type { PackGroup } from './packLimits.js';
import type {
  EnterResult,
  RoomActionErrorCode,
  RoomClientToServerEvents,
  RoomServerToClientEvents,
  RoomViewBase,
  RoomViewOf,
  SetLangResultOf,
} from './room.js';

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

/** The spy voted out has this long to name the location or the word. */
export const LAST_CHANCE_MS = 45_000;

/** What the host can change in the lobby. */
export interface RoomSettings {
  mode: SpyMode;
  difficulty: SpyDifficulty;
  /**
   * false: "Вживую", questions are asked aloud: the asker chooses whom to ask, then says the question is asked.
   * true: "Онлайн", questions and answers are written in the game (the moves `question` and `answer`).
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
  /** Live mode: whom the asker is asking right now, aloud. null while they choose. */
  askingId: string | null;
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
  /**
   * The majority accused the spy, who has one try to name the location or the word until `endsAt`
   * (server time, ms). Only now everyone learns who the spy is. null before that.
   */
  lastChance: { endsAt: number; spyId: string; spyName: string } | null;
}

/** How a round ended. */
export type RoundOutcome =
  /** The majority accused the spy, whose last try was wrong, or null: there was none. Civilians win. */
  | { kind: 'spy-caught'; guess: string | null }
  /** The majority accused a civilian: the spy wins. */
  | { kind: 'wrong-accusation'; accusedId: string; accusedName: string }
  /** The spy named the location (or the word), maybe with the last chance after the vote: the spy wins. */
  | { kind: 'spy-guessed'; guess: string; lastChance: boolean }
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
 * The game as one player sees it. The server sends every player their own
 * copy: identical except for `card` and the language of the built-in locations and words.
 */
export interface SpyGameView {
  id: typeof SPY.id;
  settings: RoomSettings;
  /** Rounds started in this room so far (1 for the first round). */
  roundNumber: number;
  /** Only while playing. */
  round: RoundInfo | null;
  /** Only on the results screen. */
  result: RoundResult | null;
  /** Your card while a round is on, otherwise null. */
  card: Card | null;
  /**
   * The host's own packs brought into this room (names and sizes only, never the contents).
   * The built-in sets come once, on entering (SpyCatalogInfo).
   */
  customSets: LocationSetInfo[];
  customWordSets: WordSetInfo[];
}

/** The built-in sets, named in the player's language. */
export interface SpyCatalogInfo {
  locationSets: LocationSetInfo[];
  wordSets: WordSetInfo[];
}

/** The room as it is sent. */
export type SpyRoomView = RoomViewOf<SpyGameView>;
export type SpyEnterResult = EnterResult<SpyRoomView, SpyCatalogInfo>;

/** The room as the screens read it: everything side by side. */
export type RoomView = RoomViewBase & Omit<SpyGameView, 'id'>;
export type EnterRoomResult =
  | ({ ok: true; playerId: string; sessionToken: string; room: RoomView } & SpyCatalogInfo)
  | Extract<SpyEnterResult, { ok: false }>;

export function spyRoom({ game, ...common }: SpyRoomView): RoomView {
  const { id: _, ...spy } = game;
  return { ...common, ...spy };
}

export function spyEntered(result: SpyEnterResult): EnterRoomResult {
  if (!result.ok) return result;
  const { room, catalog, ...session } = result;
  return { ...session, room: spyRoom(room), ...catalog };
}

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
  /** `ask`, `asked` or `unask` in an online room, or `question` / `answer` in a live one. */
  | 'NOT_IN_THIS_MODE'
  /** An empty or too long question or answer. */
  | 'INVALID_TEXT'
  /** The last question has no answer yet. */
  | 'AWAITING_ANSWER'
  /** `asked` or `unask` before choosing whom to ask. */
  | 'NOBODY_CHOSEN'
  /** The spy has been voted out: only the spy's last try counts now. */
  | 'LAST_CHANCE'
  /** Nobody asked you anything. */
  | 'NOT_ASKED'
  /** Messages too close to each other (MESSAGE_INTERVAL_MS). */
  | 'TOO_FAST'
  /** MAX_FEED_ENTRIES questions this round already. */
  | 'FEED_FULL';

export type GameActionResult = { ok: true } | { ok: false; error: GameErrorCode };

/** What a player may do in "Spy" (the event game:action). */
export type SpyAction =
  /**
   * Live mode, the asker chooses whom to ask, then asks aloud. Not yourself, and not right back
   * whoever just asked you. The turn stays until `asked`.
   */
  | { type: 'ask'; targetId: string }
  /** Live mode, the asker: the question has been asked, the turn passes to the player chosen. */
  | { type: 'asked' }
  /** Live mode, the asker: choose somebody else. */
  | { type: 'unask' }
  /** Online mode, the asker: write a question to a player (the same rules as `ask`). */
  | { type: 'question'; targetId: string; text: string }
  /** Online mode, the player asked: answer. Then it's their turn to ask. */
  | { type: 'answer'; text: string }
  /** Vote that `suspectId` is the spy; null withdraws the vote. */
  | { type: 'vote'; suspectId: string | null }
  /**
   * Spy only: name the location or word, one from the card's `choices` or typed if there are none.
   * Ends the round either way.
   */
  | { type: 'guess'; guess: string }
  /** Host only: end the round without a majority (the spy wins), or the spy's last chance (civilians win). */
  | { type: 'end' }
  /** Host only: from the results back to the lobby (to change settings). */
  | { type: 'toLobby' };

/** Events the client sends to the server. */
export type SpyClientToServerEvents = RoomClientToServerEvents<
  SpyRoomView,
  SpyCatalogInfo,
  RoomSettings,
  SpyAction,
  GameErrorCode
>;

/** Events the server sends to the client. */
export type SpyServerToClientEvents = RoomServerToClientEvents<SpyRoomView>;
