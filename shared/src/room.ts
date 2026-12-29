// What every game shares: the room, its players, coming in and coming back, companies.
// Knows nothing about any game (server/src/sharedBoundaries.test.ts checks it).
import type { PackLang } from './packLimits.js';

/** The one Socket.IO namespace: a room is found by its code alone, whatever game it plays. */
export const ROOMS_NAMESPACE = '/rooms';

export const ROOM_CODE_LENGTH = 4;
export const MAX_NAME_LENGTH = 20;

/** A company: a pinned room with a permanent code and a name (SPEC 4). */
export const MAX_COMPANY_NAME_LENGTH = 30;
/** How many companies one owner (one browser's owner token) may pin. */
export const MAX_COMPANIES_PER_OWNER = 10;

/** How long a player who lost the connection keeps their place (phone locked, tunnel…). */
export const RECONNECT_GRACE_MS = 5 * 60_000;

/** A player as every client sees them. */
export interface PlayerView {
  id: string;
  name: string;
  isHost: boolean;
  /** False while the player's phone is offline (they keep their place for a while). */
  connected: boolean;
}

export type RoomPhase = 'lobby' | 'playing' | 'results';

export interface CompanyView {
  name: string;
  /** You are its owner (you came in with its owner token): you may delete it. */
  isOwner: boolean;
}

/** The part of a room's state that is the same for every game. */
export interface RoomViewBase {
  code: string;
  /** In join order. */
  players: PlayerView[];
  phase: RoomPhase;
  /** Set when the room is pinned as a company: its code is permanent. */
  company: CompanyView | null;
}

/** A room as it is sent: what is common, and in `game` which game it is and what it shows this player. */
export interface RoomViewOf<Game extends { id: string }> extends RoomViewBase {
  game: Game;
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
  | 'SERVER_FULL'
  /** room:create with a game this server doesn't have. */
  | 'UNKNOWN_GAME';

/** `Room`: the game's view of a room. `Catalog`: what the game sends once, in the player's language. */
export type EnterResult<Room, Catalog> =
  | {
      ok: true;
      playerId: string;
      /** Secret proof that this phone is this player. Keep it; never shown to others. */
      sessionToken: string;
      room: Room;
      catalog: Catalog;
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

/** Why a move in a game is refused, whatever the game. Games add their own reasons. */
export type RoomActionErrorCode =
  | 'NOT_IN_ROOM'
  | 'NOT_HOST'
  | 'NOT_ENOUGH_PLAYERS'
  | 'GAME_IN_PROGRESS'
  | 'NO_GAME'
  | 'NO_RESULTS'
  /** Not a move of the room's game. */
  | 'INVALID_ACTION';

export type PinErrorCode =
  | 'NOT_IN_ROOM'
  | 'NOT_HOST'
  | 'ALREADY_PINNED'
  /** Empty or longer than MAX_COMPANY_NAME_LENGTH. */
  | 'INVALID_COMPANY_NAME'
  /** Too many companies from this address today. */
  | 'TOO_MANY_TRIES'
  | 'TOO_MANY_COMPANIES'
  /** The rooms of this game can't be pinned yet. */
  | 'NOT_IN_THIS_GAME';

export type SetGameErrorCode =
  | 'NOT_IN_ROOM'
  | 'NOT_HOST'
  | 'GAME_IN_PROGRESS'
  | 'UNKNOWN_GAME'
  /** A company's room keeps its game: the database remembers the settings of one game only. */
  | 'NOT_IN_THIS_GAME';
export type SetGameResult = { ok: true } | { ok: false; error: SetGameErrorCode };

export type DeleteCompanyErrorCode = 'NOT_IN_ROOM' | 'NOT_PINNED' | 'NOT_OWNER';
export type DeleteCompanyResult = { ok: true } | { ok: false; error: DeleteCompanyErrorCode };

/** On success: the owner token to keep (the one sent, or a new one if none was sent). */
export type PinRoomResult = { ok: true; ownerToken: string } | { ok: false; error: PinErrorCode };

export type SetLangResultOf<Catalog> = { ok: true; catalog: Catalog } | { ok: false; error: 'NOT_IN_ROOM' };

/**
 * Events the client sends to the server in every game. `lang` on entering is the language this player
 * reads: the built-in content comes in it (no language: Russian).
 */
export interface RoomClientToServerEvents<Room, Catalog, Settings, Action, ActionError extends string> {
  /** `game`: the id of the game to play (games.ts). */
  'room:create': (
    payload: { name: string; game: string; lang?: PackLang },
    ack: (result: EnterResult<Room, Catalog>) => void,
  ) => void;
  /**
   * A company's code always works: with nobody in it, the room opens again. `ownerToken` (the
   * browser's owner token, if it has one) makes the company's owner its host.
   */
  'room:join': (
    payload: { code: string; name: string; lang?: PackLang; ownerToken?: string },
    ack: (result: EnterResult<Room, Catalog>) => void,
  ) => void;
  /**
   * Back to the saved place after a lost connection or a page reload. If it is gone (a restart) but the code is a company's, the phone comes
   * in again by its name, as a new player (a new playerId and sessionToken in the answer).
   */
  'room:resume': (payload: SavedSession & { lang?: PackLang; ownerToken?: string }, ack: (result: EnterResult<Room, Catalog>) => void) => void;
  /** The player chose another language while in a room. */
  'player:setLang': (payload: { lang: PackLang }, ack: (result: SetLangResultOf<Catalog>) => void) => void;
  /** Leave for good: the place is freed at once. */
  'room:leave': () => void;
  /** Host only. Send just the fields that change. */
  'room:updateSettings': (
    patch: Partial<Settings>,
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
   * Host only, not while a game is played: the room plays another game (its id, games.ts). The code,
   * the players and the host stay. Everybody gets 'room:game'.
   */
  'room:setGame': (payload: { game: string }, ack: (result: SetGameResult) => void) => void;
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
  'game:start': (ack: (result: { ok: true } | { ok: false; error: ActionError }) => void) => void;
  /** A move in the game: `type` says which one, the rest is the game's. */
  'game:action': (action: Action, ack: (result: { ok: true } | { ok: false; error: ActionError }) => void) => void;
  /** Asks for the server's clock (ms since epoch), to show timers in server time. */
  'clock:sync': (ack: (serverTime: number) => void) => void;
}

/** Events the server sends to the client. */
export interface RoomServerToClientEvents<Room> {
  'room:state': (room: Room) => void;
  /**
   * The room plays another game now. Its catalog (in the player's language) comes in the same
   * message, so that no screen ever sees one game with the catalog of another.
   */
  'room:game': (now: { room: Room; catalog: unknown }) => void;
  /** This connection no longer plays: the same player came back from another tab or device. */
  'session:ended': (reason: 'replaced') => void;
  /** The server is stopping for an update: rooms in memory will be gone, come back in a minute. */
  'server:restarting': () => void;
}
