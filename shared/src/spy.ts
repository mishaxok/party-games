// "Spy" game: constants and Socket.IO event contracts.

/** Socket.IO namespace of the game (same as its URL path). */
export const SPY_NAMESPACE = '/spy';

/** URL path of a room: the invite link and the QR code lead here. */
export function spyRoomPath(code: string): string {
  return `${SPY_NAMESPACE}/${code}`;
}

export const ROOM_CODE_LENGTH = 4;
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 10;
export const MAX_NAME_LENGTH = 20;

export const ROUND_MINUTES_OPTIONS = [6, 8, 10] as const;
export type RoundMinutes = (typeof ROUND_MINUTES_OPTIONS)[number];
export const DEFAULT_ROUND_MINUTES: RoundMinutes = 8;

/** What the host can change in the lobby. */
export interface RoomSettings {
  roundMinutes: RoundMinutes;
  /** At least one; in catalog order. */
  locationSetIds: string[];
}

/** A location set as clients see it (no roles: those stay on the server). */
export interface LocationSetInfo {
  id: string;
  name: string;
  locationCount: number;
}

/** A player as every client sees them. */
export interface PlayerView {
  id: string;
  name: string;
  isHost: boolean;
}

/** The secret card of one player. Only its owner ever receives it. */
export type Card =
  | { isSpy: false; location: string; role: string }
  | {
      isSpy: true;
      /** Every location the round could be at (alphabetical), so the spy can guess. */
      locations: string[];
    };

export type RoomPhase = 'lobby' | 'playing';

/** Public facts about the round in progress: the same for every player. */
export interface RoundInfo {
  /** Server time (ms since epoch) when the round's time runs out. */
  endsAt: number;
  durationMs: number;
  /** The player who asks the first question. */
  firstAskerId: string;
}

/**
 * Room state as one player sees it. The server sends every player their own
 * copy: identical except for `card`.
 */
export interface RoomView {
  code: string;
  /** In join order. */
  players: PlayerView[];
  settings: RoomSettings;
  phase: RoomPhase;
  /** Rounds started in this room so far (1 for the first round). */
  roundNumber: number;
  /** Null while in the lobby. */
  round: RoundInfo | null;
  /** Your card while a round is on, otherwise null. */
  card: Card | null;
}

export type RoomErrorCode =
  | 'INVALID_NAME'
  | 'INVALID_CODE'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'NAME_TAKEN'
  | 'GAME_IN_PROGRESS';

export type EnterRoomResult =
  | { ok: true; playerId: string; room: RoomView; locationSets: LocationSetInfo[] }
  | { ok: false; error: RoomErrorCode };

export type SettingsErrorCode = 'NOT_IN_ROOM' | 'NOT_HOST' | 'INVALID_SETTINGS' | 'GAME_IN_PROGRESS';

export type UpdateSettingsResult = { ok: true } | { ok: false; error: SettingsErrorCode };

export type GameErrorCode =
  | 'NOT_IN_ROOM'
  | 'NOT_HOST'
  | 'NOT_ENOUGH_PLAYERS'
  | 'GAME_IN_PROGRESS'
  | 'NO_GAME';

export type GameActionResult = { ok: true } | { ok: false; error: GameErrorCode };

/** Events the client sends to the server. */
export interface SpyClientToServerEvents {
  'room:create': (payload: { name: string }, ack: (result: EnterRoomResult) => void) => void;
  'room:join': (payload: { code: string; name: string }, ack: (result: EnterRoomResult) => void) => void;
  'room:leave': () => void;
  /** Host only. Send just the fields that change. */
  'room:updateSettings': (
    patch: Partial<RoomSettings>,
    ack: (result: UpdateSettingsResult) => void,
  ) => void;
  /** Host only: deal the cards and start a round. */
  'game:start': (ack: (result: GameActionResult) => void) => void;
  /** Host only: stop the round and go back to the lobby. */
  'game:end': (ack: (result: GameActionResult) => void) => void;
  /** Asks for the server's clock (ms since epoch), to show timers in server time. */
  'clock:sync': (ack: (serverTime: number) => void) => void;
}

/** Events the server sends to the client. */
export interface SpyServerToClientEvents {
  'room:state': (room: RoomView) => void;
}
