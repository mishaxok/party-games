// Rooms and players, the same for every game: who is here, who is the host, who is offline, the
// company. Nothing of the games' rules: a game keeps its own things in `room.game`.
// Pure: no sockets, no global state. Every function returns new data instead of changing its
// input, which keeps it easy to test.
import {
  MAX_COMPANY_NAME_LENGTH,
  MAX_NAME_LENGTH,
  ROOM_CODE_LENGTH,
  type DeleteCompanyErrorCode,
  type PackLang,
  type PinErrorCode,
  type RoomErrorCode,
  type RoomViewBase,
} from '@party/shared';
import { CODE_ALPHABET, generateCode, normalizeCode } from '../codes.js';

export interface Player {
  /** Public: every player in the room sees it. */
  id: string;
  name: string;
  /** Secret: only this player's phone knows it. Needed to come back after a lost connection. */
  token: string;
  /** Since when the phone is offline (server time, ms); null: it is here. */
  offlineSince: number | null;
  /** The language this player reads: their copy of the room comes in it. */
  lang: PackLang;
}

export function newPlayer(id: string, name: string, token: string, lang: PackLang = 'ru'): Player {
  return { id, name, token, offlineSince: null, lang };
}

/** The player, if `token` proves it is really them. */
export function findSession(room: Room, playerId: string, token: string): Player | undefined {
  return room.players.find((p) => p.id === playerId && p.token === token);
}

/** The phone lost its connection (`now`: server time, ms) or came back. */
export function setConnected<Slot extends AnyGameSlot>(
  room: Room<Slot>,
  playerId: string,
  connected: boolean,
  now: number,
): Room<Slot> {
  const offlineSince = connected ? null : now;
  return { ...room, players: room.players.map((p) => (p.id === playerId ? { ...p, offlineSince } : p)) };
}

export function setLang<Slot extends AnyGameSlot>(room: Room<Slot>, playerId: string, lang: PackLang): Room<Slot> {
  return { ...room, players: room.players.map((p) => (p.id === playerId ? { ...p, lang } : p)) };
}

export interface RoomCompany {
  name: string;
  /** SHA-256 of the owner's token (owner.ts): whoever comes with the token is the owner. */
  ownerTokenHash: string;
}

/** The game in a room. Only the game itself knows what is inside. */
export interface GameSlot<Settings, Memory, State> {
  /** The host's choice; a company keeps it in the database. */
  settings: Settings;
  /** Lives while the room is open. */
  memory: Memory;
  /** The game being played, or its results; null in the lobby. */
  state: State | null;
}

export type AnyGameSlot = GameSlot<unknown, unknown, unknown>;

export interface Room<Slot extends AnyGameSlot = AnyGameSlot> {
  code: string;
  hostId: string;
  /** In join order. */
  players: Player[];
  game: Slot;
  /** Set when the room is pinned as a company (its code is then permanent). */
  company: RoomCompany | null;
  /** The company's owner, while they are in the room: they are its host. */
  ownerId: string | null;
}

export type RoomResult<Slot extends AnyGameSlot> =
  | { ok: true; room: Room<Slot> }
  | { ok: false; error: RoomErrorCode };

export const ROOM_CODE_ALPHABET = CODE_ALPHABET;

export function generateRoomCode(
  isTaken: (code: string) => boolean,
  random: () => number = Math.random,
): string {
  return generateCode(ROOM_CODE_LENGTH, isTaken, random);
}

/** Turns what a player typed (or what is in the link) into a room code. */
export function normalizeRoomCode(input: string): string {
  return normalizeCode(input);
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

/**
 * A new room with its first player as the host. A company's room opens again the same way when
 * someone comes in by its code: then `company` is set, and `hostIsOwner` if that's the owner.
 */
export function createRoom<Slot extends AnyGameSlot>(
  code: string,
  host: Player,
  game: Slot,
  company: RoomCompany | null = null,
  hostIsOwner = false,
): Room<Slot> {
  return { code, hostId: host.id, players: [host], game, company, ownerId: company && hostIsOwner ? host.id : null };
}

/** What the game says about newcomers: the core doesn't know its rules. */
export interface Entry {
  /** Nobody comes in now (a game is being played). */
  closed: boolean;
  maxPlayers: number;
}

/**
 * Adds a player. The company's owner becomes the host on coming in (SPEC, clarification 11:
 * the host is the owner if they are in the room, otherwise whoever came first).
 */
export function addPlayer<Slot extends AnyGameSlot>(
  room: Room<Slot>,
  player: Player,
  entry: Entry,
  isOwner = false,
): RoomResult<Slot> {
  if (entry.closed) return { ok: false, error: 'GAME_IN_PROGRESS' };
  if (room.players.length >= entry.maxPlayers) return { ok: false, error: 'ROOM_FULL' };

  const lowerName = player.name.toLowerCase();
  if (room.players.some((p) => p.name.toLowerCase() === lowerName)) {
    return { ok: false, error: 'NAME_TAKEN' };
  }

  const players = [...room.players, player];
  if (isOwner && room.company) return { ok: true, room: { ...room, players, hostId: player.id, ownerId: player.id } };
  return { ok: true, room: { ...room, players } };
}

/** Trims, collapses spaces and drops control characters; null if empty or too long. */
export function normalizeCompanyName(input: string): string | null {
  const name = input.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().replace(/\s+/g, ' ');
  if (name.length === 0 || name.length > MAX_COMPANY_NAME_LENGTH) return null;
  return name;
}

/**
 * The host pins the room as a company: from now on its code is permanent, and the host is its
 * owner. The caller saves the company (CompanyStore) and only then keeps this room.
 */
export function pinRoom<Slot extends AnyGameSlot>(
  room: Room<Slot>,
  playerId: string,
  name: string,
  ownerTokenHash: string,
): { ok: true; room: Room<Slot> } | { ok: false; error: PinErrorCode } {
  if (room.hostId !== playerId) return { ok: false, error: 'NOT_HOST' };
  if (room.company) return { ok: false, error: 'ALREADY_PINNED' };
  const clean = normalizeCompanyName(name);
  if (!clean) return { ok: false, error: 'INVALID_COMPANY_NAME' };
  return { ok: true, room: { ...room, company: { name: clean, ownerTokenHash }, ownerId: playerId } };
}

/** The owner deletes the company: the room goes on as an ordinary one. */
export function unpinRoom<Slot extends AnyGameSlot>(
  room: Room<Slot>,
  playerId: string,
): { ok: true; room: Room<Slot> } | { ok: false; error: DeleteCompanyErrorCode } {
  if (!room.company) return { ok: false, error: 'NOT_PINNED' };
  if (room.ownerId !== playerId) return { ok: false, error: 'NOT_OWNER' };
  return { ok: true, room: { ...room, company: null, ownerId: null } };
}

/**
 * Returns the room without the player, or null if nobody is left. What becomes of the game being
 * played is up to the game: tell it next.
 */
export function removePlayer<Slot extends AnyGameSlot>(room: Room<Slot>, playerId: string): Room<Slot> | null {
  const players = room.players.filter((p) => p.id !== playerId);
  const [first] = players;
  if (!first) return null;

  // If the host left, the longest-staying player becomes the new host.
  const hostId = room.hostId === playerId ? first.id : room.hostId;
  const ownerId = room.ownerId === playerId ? null : room.ownerId;
  return { ...room, hostId, ownerId, players };
}

/** What every game shows of the room to `viewerId`; the game adds its own part. */
export function commonView(room: Room, viewerId: string | null): Pick<RoomViewBase, 'code' | 'players' | 'company'> {
  return {
    code: room.code,
    // Explicit fields only: the token must never leave the server.
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      isHost: p.id === room.hostId,
      connected: p.offlineSince === null,
    })),
    // The name only: the owner's token hash stays on the server.
    company: room.company ? { name: room.company.name, isOwner: viewerId !== null && room.ownerId === viewerId } : null,
  };
}
