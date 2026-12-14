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

/** A player as every client sees them. */
export interface PlayerView {
  id: string;
  name: string;
  isHost: boolean;
}

/** Room state the server broadcasts to everyone in the room. */
export interface RoomView {
  code: string;
  /** In join order. */
  players: PlayerView[];
}

export type RoomErrorCode = 'INVALID_NAME' | 'INVALID_CODE' | 'ROOM_NOT_FOUND' | 'ROOM_FULL' | 'NAME_TAKEN';

export type EnterRoomResult =
  | { ok: true; playerId: string; room: RoomView }
  | { ok: false; error: RoomErrorCode };

/** Events the client sends to the server. */
export interface SpyClientToServerEvents {
  'room:create': (payload: { name: string }, ack: (result: EnterRoomResult) => void) => void;
  'room:join': (payload: { code: string; name: string }, ack: (result: EnterRoomResult) => void) => void;
  'room:leave': () => void;
}

/** Events the server sends to the client. */
export interface SpyServerToClientEvents {
  'room:state': (room: RoomView) => void;
}
