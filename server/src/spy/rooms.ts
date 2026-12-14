// Pure room logic: no sockets, no global state. Every function returns new data
// instead of changing its input, which keeps it easy to test.
import {
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  ROOM_CODE_LENGTH,
  type RoomErrorCode,
  type RoomSettings,
  type RoomView,
} from '@party/shared';

export interface Player {
  id: string;
  name: string;
}

export interface Room {
  code: string;
  hostId: string;
  /** In join order. */
  players: Player[];
  settings: RoomSettings;
}

export type RoomResult = { ok: true; room: Room } | { ok: false; error: RoomErrorCode };

/** Latin letters without I and O, which are easy to mix up with 1 and 0. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generateRoomCode(
  isTaken: (code: string) => boolean,
  random: () => number = Math.random,
): string {
  for (;;) {
    let code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
      code += ROOM_CODE_ALPHABET[Math.floor(random() * ROOM_CODE_ALPHABET.length)];
    }
    if (!isTaken(code)) return code;
  }
}

/** Turns what a player typed (or what is in the link) into a room code. */
export function normalizeRoomCode(input: string): string {
  // Players type codes on phones, so be forgiving: "  abcd " -> "ABCD".
  return input.trim().toUpperCase();
}

export function isValidRoomCode(code: string): boolean {
  return (
    code.length === ROOM_CODE_LENGTH && [...code].every((char) => ROOM_CODE_ALPHABET.includes(char))
  );
}

/** Trims and collapses spaces; returns null if the name is empty or too long. */
export function normalizeName(input: string): string | null {
  const name = input.trim().replace(/\s+/g, ' ');
  if (name.length === 0 || name.length > MAX_NAME_LENGTH) return null;
  return name;
}

export function createRoom(code: string, host: Player, settings: RoomSettings): Room {
  return { code, hostId: host.id, players: [host], settings };
}

export function addPlayer(room: Room, player: Player): RoomResult {
  if (room.players.length >= MAX_PLAYERS) return { ok: false, error: 'ROOM_FULL' };

  const lowerName = player.name.toLowerCase();
  if (room.players.some((p) => p.name.toLowerCase() === lowerName)) {
    return { ok: false, error: 'NAME_TAKEN' };
  }

  return { ok: true, room: { ...room, players: [...room.players, player] } };
}

/** Returns the room without the player, or null if nobody is left. */
export function removePlayer(room: Room, playerId: string): Room | null {
  const players = room.players.filter((p) => p.id !== playerId);
  const [first] = players;
  if (!first) return null;

  // If the host left, the longest-staying player becomes the new host.
  const hostId = room.hostId === playerId ? first.id : room.hostId;
  return { ...room, hostId, players };
}

export function toRoomView(room: Room): RoomView {
  return {
    code: room.code,
    players: room.players.map((p) => ({ id: p.id, name: p.name, isHost: p.id === room.hostId })),
    settings: { ...room.settings, locationSetIds: [...room.settings.locationSetIds] },
  };
}
