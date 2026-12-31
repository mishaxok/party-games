// Photos taken during a game: /api/photos. They live in the server's memory while the game needs them.
import type { SavedSession } from './room.js';

export const PHOTOS_API = '/api/photos';

export const PHOTO_LIMITS = {
  /** The longer side, px. The browser makes a photo smaller before it is sent. */
  side: 720,
  bytes: 300 * 1024,
} as const;

export type PhotoErrorCode =
  /** Not a player of this room (any more). */
  | 'UNAUTHORIZED'
  | 'NOT_FOUND'
  /** The game does not wait for a photo of this player. */
  | 'NOT_NOW'
  | 'TOO_LARGE'
  | 'NOT_A_PHOTO'
  /** The room or the server has as many photos as it can hold. */
  | 'NO_ROOM_LEFT'
  | 'RATE_LIMITED'
  | 'BAD_REQUEST';

/** POST: the body is the JPEG itself. */
export interface PhotoResponse {
  id: string;
}

/** Who asks, for the Authorization header: an address would end up in logs and history. */
export const photoAuthorization = ({ code, playerId, sessionToken }: SavedSession): string => `Bearer ${code}.${playerId}.${sessionToken}`;
