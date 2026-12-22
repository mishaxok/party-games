// Pure room logic: no sockets, no global state. Every function returns new data
// instead of changing its input, which keeps it easy to test.
import {
  MAX_COMPANY_NAME_LENGTH,
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  MIN_PLAYERS,
  ROOM_CODE_LENGTH,
  type Card,
  type FeedEntry,
  type DeleteCompanyErrorCode,
  type PinErrorCode,
  type RoomErrorCode,
  type RoomPhase,
  type RoundResult,
  type RoomSettings,
  type RoomView,
  type SpyDifficulty,
  type SpyMode,
  spyHint,
} from '@party/shared';
import { toLocationSetInfo, toWordSetInfo, type LocationSet, type SpyCatalog, type WordSet } from './content.js';

export interface Player {
  /** Public: every player in the room sees it. */
  id: string;
  name: string;
  /** Secret: only this player's phone knows it. Needed to come back after a lost connection. */
  token: string;
  /** False while the phone is offline; the place is kept for RECONNECT_GRACE_MS. */
  connected: boolean;
}

export function newPlayer(id: string, name: string, token: string): Player {
  return { id, name, token, connected: true };
}

/** The player, if `token` proves it is really them. */
export function findSession(room: Room, playerId: string, token: string): Player | undefined {
  return room.players.find((p) => p.id === playerId && p.token === token);
}

export function setConnected(room: Room, playerId: string, connected: boolean): Room {
  return {
    ...room,
    players: room.players.map((p) => (p.id === playerId ? { ...p, connected } : p)),
  };
}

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
  location: string;
  /** Its category (`## category` or the pack's title): the spy sees it if spyHint says so. */
  category: string;
  spyId: string;
  /**
   * Everyone dealt in, by player id: names stay known for the statistics even after a player
   * leaves mid-round (nobody joins during a round).
   */
  names: Record<string, string>;
  /** The packs the round was dealt from (id and title), for the statistics. */
  packs: { id: string; title: string }[];
  /** Role of every non-spy player, by player id (none in words mode). */
  roles: Record<string, string>;
  /** Every location (or word) of the chosen sets, alphabetical: the spy's list, if spyHint shows it. */
  choices: string[];
  /** voter id -> suspect id. */
  votes: Record<string, string>;
}

export interface Room {
  code: string;
  hostId: string;
  /** In join order. */
  players: Player[];
  settings: RoomSettings;
  /** Set while a round is being played. */
  round: Round | null;
  /** Set on the results screen (then `round` is null). */
  result: RoundResult | null;
  roundNumber: number;
  /** The host's own packs brought into this room: copies, so later edits of a pack don't reach it. */
  customSets: LocationSet[];
  customWordSets: WordSet[];
  /** Set when the room is pinned as a company (its code is then permanent). */
  company: RoomCompany | null;
  /** The company's owner, while they are in the room: they are its host. */
  ownerId: string | null;
}

export interface RoomCompany {
  name: string;
  /** SHA-256 of the owner's token (owner.ts): whoever comes with the token is the owner. */
  ownerTokenHash: string;
}

/** Everything this room can play: the built-in sets, then its own packs. */
export function roomCatalog(room: Room, catalog: SpyCatalog): SpyCatalog {
  return {
    sets: [...catalog.sets, ...room.customSets],
    wordSets: [...catalog.wordSets, ...room.customWordSets],
  };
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

/**
 * A new room with its first player as the host. A company's room opens again the same way when
 * someone comes in by its code: then `company` is set, and `hostIsOwner` if that's the owner.
 */
export function createRoom(
  code: string,
  host: Player,
  settings: RoomSettings,
  company: RoomCompany | null = null,
  hostIsOwner = false,
): Room {
  return {
    code,
    hostId: host.id,
    players: [host],
    settings,
    round: null,
    result: null,
    roundNumber: 0,
    customSets: [],
    customWordSets: [],
    company,
    ownerId: company && hostIsOwner ? host.id : null,
  };
}

/**
 * Adds a player. The company's owner becomes the host on coming in (SPEC, clarification 11:
 * the host is the owner if they are in the room, otherwise whoever came first).
 */
export function addPlayer(room: Room, player: Player, isOwner = false): RoomResult {
  // Nobody joins mid-round: they would have no card.
  if (room.round) return { ok: false, error: 'GAME_IN_PROGRESS' };
  if (room.players.length >= MAX_PLAYERS) return { ok: false, error: 'ROOM_FULL' };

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
export function pinRoom(
  room: Room,
  playerId: string,
  name: string,
  ownerTokenHash: string,
): { ok: true; room: Room } | { ok: false; error: PinErrorCode } {
  if (room.hostId !== playerId) return { ok: false, error: 'NOT_HOST' };
  if (room.company) return { ok: false, error: 'ALREADY_PINNED' };
  const clean = normalizeCompanyName(name);
  if (!clean) return { ok: false, error: 'INVALID_COMPANY_NAME' };
  return { ok: true, room: { ...room, company: { name: clean, ownerTokenHash }, ownerId: playerId } };
}

/** The owner deletes the company: the room goes on as an ordinary one. */
export function unpinRoom(
  room: Room,
  playerId: string,
): { ok: true; room: Room } | { ok: false; error: DeleteCompanyErrorCode } {
  if (!room.company) return { ok: false, error: 'NOT_PINNED' };
  if (room.ownerId !== playerId) return { ok: false, error: 'NOT_OWNER' };
  return { ok: true, room: { ...room, company: null, ownerId: null } };
}

/** Returns the room without the player, or null if nobody is left. */
export function removePlayer(room: Room, playerId: string): Room | null {
  const players = room.players.filter((p) => p.id !== playerId);
  const [first] = players;
  if (!first) return null;

  // If the host left, the longest-staying player becomes the new host.
  const hostId = room.hostId === playerId ? first.id : room.hostId;
  const ownerId = room.ownerId === playerId ? null : room.ownerId;
  return { ...room, hostId, ownerId, players, round: roundWithout(room, playerId, players.length) };
}

/** The round goes on without the player, unless it can't: then back to the lobby. */
function roundWithout(room: Room, playerId: string, playersLeft: number): Round | null {
  const { round } = room;
  if (!round) return null;
  if (round.spyId === playerId || playersLeft < MIN_PLAYERS) return null;
  const roles = { ...round.roles };
  delete roles[playerId];
  // The asker left: the turn goes to the next player in join order (the list wraps around).
  let { askerId, askedById, waitingForId } = round;
  if (askerId === playerId) {
    const order = room.players.map((p) => p.id);
    const at = order.indexOf(playerId);
    askerId = [...order.slice(at + 1), ...order.slice(0, at)][0]!;
    askedById = null;
    waitingForId = null; // a new asker, a new question
  } else if (askedById === playerId) {
    askedById = null;
  }
  // The player asked left: the question stays unanswered, the asker asks someone else.
  if (waitingForId === playerId) waitingForId = null;
  // Drop the player's own vote and every vote against them.
  const votes = Object.fromEntries(
    Object.entries(round.votes).filter(([voter, suspect]) => voter !== playerId && suspect !== playerId),
  );
  return { ...round, roles, votes, askerId, askedById, waitingForId };
}

/** More than half of all players. */
export function votesNeeded(playerCount: number): number {
  return Math.floor(playerCount / 2) + 1;
}

export function phaseOf(room: Room): RoomPhase {
  if (room.round) return 'playing';
  if (room.result) return 'results';
  return 'lobby';
}

/** The secret card of one player, or null outside a round. */
export function cardFor(room: Room, playerId: string): Card | null {
  const { round } = room;
  if (!round) return null;
  if (!room.players.some((p) => p.id === playerId)) return null;
  if (round.spyId === playerId) {
    const hint = spyHint(round.mode, round.difficulty);
    return {
      isSpy: true,
      mode: round.mode,
      category: hint.category ? round.category : null,
      choices: hint.list ? [...round.choices] : null,
    };
  }
  const isSpy = false;
  if (round.mode === 'words') return { isSpy, mode: 'words', word: round.location };
  const role = round.roles[playerId];
  return role === undefined ? null : { isSpy, mode: 'locations', location: round.location, role };
}

/** The room as `viewerId` may see it: everything public plus their own card. */
export function toRoomView(room: Room, viewerId: string): RoomView {
  return {
    code: room.code,
    // Explicit fields only: the token must never leave the server.
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      isHost: p.id === room.hostId,
      connected: p.connected,
    })),
    settings: {
      ...room.settings,
      locationSetIds: [...room.settings.locationSetIds],
      wordSetIds: [...room.settings.wordSetIds],
    },
    phase: phaseOf(room),
    roundNumber: room.roundNumber,
    round: room.round
      ? {
          endsAt: room.round.endsAt,
          durationMs: room.round.durationMs,
          firstAskerId: room.round.firstAskerId,
          askerId: room.round.askerId,
          askedById: room.round.askedById,
          turnCount: room.round.turns.length,
          feed: room.round.feed.map((entry) => ({ ...entry })),
          waitingForId: room.round.waitingForId,
          votes: { ...room.round.votes },
          votesNeeded: votesNeeded(room.players.length),
        }
      : null,
    result: room.result ? structuredClone(room.result) : null,
    card: cardFor(room, viewerId),
    // Names and sizes only: the locations, roles and words stay on the server.
    customSets: toLocationSetInfo(room.customSets),
    customWordSets: toWordSetInfo(room.customWordSets),
    // The name only: the owner's token hash stays on the server.
    company: room.company ? { name: room.company.name, isOwner: room.ownerId === viewerId } : null,
  };
}
