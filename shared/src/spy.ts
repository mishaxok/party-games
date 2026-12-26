// "Spy" game: constants and Socket.IO event contracts.
import type { PackGroup, PackLang } from './packLimits.js';

/** Socket.IO namespace of the game (same as its URL path). */
export const SPY_NAMESPACE = '/spy';

/** URL path of a room: the invite link and the QR code lead here. */
export function spyRoomPath(code: string): string {
  return `${SPY_NAMESPACE}/${code}`;
}

/** The statistics page of a company (its code is the room's). */
export function spyStatsPath(code: string): string {
  return `${spyRoomPath(code)}/stats`;
}

export const ROOM_CODE_LENGTH = 4;
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 10;
export const MAX_NAME_LENGTH = 20;

/** A company: a pinned room with a permanent code and a name (SPEC 4). */
export const MAX_COMPANY_NAME_LENGTH = 30;
/** How many companies one owner (one browser's owner token) may pin. */
export const MAX_COMPANIES_PER_OWNER = 10;

/** How long a player who lost the connection keeps their place (phone locked, tunnel…). */
export const RECONNECT_GRACE_MS = 5 * 60_000;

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

/** A player as every client sees them. */
export interface PlayerView {
  id: string;
  name: string;
  isHost: boolean;
  /** False while the player's phone is offline (they keep their place for a while). */
  connected: boolean;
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

export type RoomPhase = 'lobby' | 'playing' | 'results';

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
export interface RoomView {
  code: string;
  /** In join order. */
  players: PlayerView[];
  settings: RoomSettings;
  phase: RoomPhase;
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
   * The built-in sets come once, in EnterRoomResult.locationSets and wordSets.
   */
  customSets: LocationSetInfo[];
  customWordSets: WordSetInfo[];
  /** Set when the room is pinned as a company: its code is permanent. */
  company: CompanyView | null;
}

export interface CompanyView {
  name: string;
  /** You are its owner (you came in with its owner token): you may delete it. */
  isOwner: boolean;
}

export type RoomErrorCode =
  | 'INVALID_NAME'
  | 'INVALID_CODE'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'NAME_TAKEN'
  | 'GAME_IN_PROGRESS'
  /** Resume failed: no such player in the room (left, timed out) or a wrong token. */
  | 'SESSION_NOT_FOUND'
  /** Too many wrong codes or new rooms from this address (server/src/guard.ts). */
  | 'TOO_MANY_TRIES'
  /** The server has as many rooms as it can hold. */
  | 'SERVER_FULL';

export type EnterRoomResult =
  | {
      ok: true;
      playerId: string;
      /** Secret proof that this phone is this player. Keep it; never shown to others. */
      sessionToken: string;
      room: RoomView;
      locationSets: LocationSetInfo[];
      wordSets: WordSetInfo[];
    }
  | { ok: false; error: RoomErrorCode };

/** What the phone remembers (localStorage) to come back after a lost connection. */
export interface SavedSession {
  code: string;
  playerId: string;
  sessionToken: string;
  /**
   * The name the player came in with. A company's room comes back by it when the place is gone
   * (a server restart). Sessions saved before it existed have none.
   */
  name?: string;
}

export type SettingsErrorCode =
  | 'NOT_IN_ROOM'
  | 'NOT_HOST'
  | 'INVALID_SETTINGS'
  | 'GAME_IN_PROGRESS'
  /** No such pack, or the token isn't its owner's (the server doesn't say which). */
  | 'PACK_NOT_FOUND'
  | 'TOO_MANY_PACKS';

export type UpdateSettingsResult = { ok: true } | { ok: false; error: SettingsErrorCode };

export type GameErrorCode =
  | 'NOT_IN_ROOM'
  | 'NOT_HOST'
  | 'NOT_ENOUGH_PLAYERS'
  | 'GAME_IN_PROGRESS'
  | 'NO_GAME'
  | 'NO_RESULTS'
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

export type PinErrorCode =
  | 'NOT_IN_ROOM'
  | 'NOT_HOST'
  | 'ALREADY_PINNED'
  /** Empty or longer than MAX_COMPANY_NAME_LENGTH. */
  | 'INVALID_COMPANY_NAME'
  /** Too many companies from this address today. */
  | 'TOO_MANY_TRIES'
  | 'TOO_MANY_COMPANIES';

export type DeleteCompanyErrorCode = 'NOT_IN_ROOM' | 'NOT_PINNED' | 'NOT_OWNER';
export type DeleteCompanyResult = { ok: true } | { ok: false; error: DeleteCompanyErrorCode };

/** On success: the owner token to keep (the one sent, or a new one if none was sent). */
export type PinRoomResult = { ok: true; ownerToken: string } | { ok: false; error: PinErrorCode };

/** The built-in sets again, named in the new language. The room itself comes with 'room:state'. */
export type SetLangResult =
  | { ok: true; locationSets: LocationSetInfo[]; wordSets: WordSetInfo[] }
  | { ok: false; error: 'NOT_IN_ROOM' };

/**
 * Events the client sends to the server. `lang` on entering is the language this player reads:
 * the built-in locations, roles and words come in it (no language: Russian).
 */
export interface SpyClientToServerEvents {
  'room:create': (payload: { name: string; lang?: PackLang }, ack: (result: EnterRoomResult) => void) => void;
  /**
   * A company's code always works: with nobody in it, the room opens again. `ownerToken` (the
   * browser's owner token, if it has one) makes the company's owner its host.
   */
  'room:join': (
    payload: { code: string; name: string; lang?: PackLang; ownerToken?: string },
    ack: (result: EnterRoomResult) => void,
  ) => void;
  /** Come back to a room after a lost connection or a page reload. */
  /**
   * Back to the saved place. If it is gone (a restart) but the code is a company's, the phone comes
   * in again by its name, as a new player (a new playerId and sessionToken in the answer).
   */
  'room:resume': (payload: SavedSession & { lang?: PackLang; ownerToken?: string }, ack: (result: EnterRoomResult) => void) => void;
  /** The player chose another language while in a room. */
  'player:setLang': (payload: { lang: PackLang }, ack: (result: SetLangResult) => void) => void;
  /** Leave for good: the place is freed at once. */
  'room:leave': () => void;
  /** Host only. Send just the fields that change. */
  'room:updateSettings': (
    patch: Partial<RoomSettings>,
    ack: (result: UpdateSettingsResult) => void,
  ) => void;
  /**
   * Host only, in the lobby: bring one of your own packs (locations or words) into the room and choose it.
   * The token proves the pack is yours; the server copies the pack into the room (later edits
   * of the pack don't touch this room until it is added again).
   */
  'room:addPack': (
    payload: { packId: string; ownerToken: string },
    ack: (result: UpdateSettingsResult) => void,
  ) => void;
  /**
   * Host only: pin the room as a company with this name. Its code becomes permanent; the owner
   * is whoever holds `ownerToken` (no token yet → the server issues one in the answer).
   */
  'room:pin': (payload: { name: string; ownerToken?: string }, ack: (result: PinRoomResult) => void) => void;
  /**
   * The owner only: delete the company with all its statistics. The room stays as an ordinary
   * one; its code is gone once everybody leaves.
   */
  'company:delete': (ack: (result: DeleteCompanyResult) => void) => void;
  /** Host only: deal the cards and start a round. */
  'game:start': (ack: (result: GameActionResult) => void) => void;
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
  /** Host only: from the results back to the lobby (to change settings). */
  'game:toLobby': (ack: (result: GameActionResult) => void) => void;
  /** Asks for the server's clock (ms since epoch), to show timers in server time. */
  'clock:sync': (ack: (serverTime: number) => void) => void;
}

/** Events the server sends to the client. */
export interface SpyServerToClientEvents {
  'room:state': (room: RoomView) => void;
  /** This connection no longer plays: the same player came back from another tab or device. */
  'session:ended': (reason: 'replaced') => void;
  /** The server is stopping for an update: rooms in memory will be gone, come back in a minute. */
  'server:restarting': () => void;
}
