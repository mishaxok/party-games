// Socket.IO glue for the "Spy" game: turns events into calls of the pure
// functions from rooms.ts / settings.ts / game.ts and keeps the rooms in memory.
import { randomUUID } from 'node:crypto';
import type { Namespace, Server, Socket } from 'socket.io';
import {
  SPY_NAMESPACE,
  type EnterRoomResult,
  type SpyClientToServerEvents,
  type SpyServerToClientEvents,
} from '@party/shared';
import {
  addPlayer,
  createRoom,
  generateRoomCode,
  isValidRoomCode,
  normalizeName,
  normalizeRoomCode,
  removePlayer,
  toRoomView,
  type Room,
} from './rooms.js';
import { toLocationSetInfo, type LocationCatalog } from './content.js';
import { backToLobby, castVote, endRound, guessLocation, resolveVotes, startRound } from './game.js';
import { defaultSettings, updateSettings } from './settings.js';

/** What the server remembers about each connection. */
interface SpySocketData {
  roomCode?: string;
  playerId?: string;
}

type SpyNamespace = Namespace<SpyClientToServerEvents, SpyServerToClientEvents, object, SpySocketData>;
type SpySocket = Socket<SpyClientToServerEvents, SpyServerToClientEvents, object, SpySocketData>;

/** Clients are not trusted: payloads may be anything. */
function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export function registerSpy(io: Server, catalog: LocationCatalog): void {
  const nsp = io.of(SPY_NAMESPACE) as unknown as SpyNamespace;
  const rooms = new Map<string, Room>();
  const locationSets = toLocationSetInfo(catalog);

  /**
   * Sends the room to everyone in it. Each player gets a personal copy with
   * only their own card, so secrets never reach the wrong phone.
   */
  function broadcast(room: Room): void {
    for (const socketId of nsp.adapter.rooms.get(room.code) ?? []) {
      const socket = nsp.sockets.get(socketId);
      const playerId = socket?.data.playerId;
      if (socket && playerId) socket.emit('room:state', toRoomView(room, playerId));
    }
  }

  function enter(socket: SpySocket, room: Room, playerId: string): EnterRoomResult {
    rooms.set(room.code, room);
    socket.data.roomCode = room.code;
    socket.data.playerId = playerId;
    void socket.join(room.code);
    broadcast(room);
    return { ok: true, playerId, room: toRoomView(room, playerId), locationSets };
  }

  function leave(socket: SpySocket): void {
    const { roomCode, playerId } = socket.data;
    if (!roomCode || !playerId) return;

    socket.data = {};
    void socket.leave(roomCode);

    const room = rooms.get(roomCode);
    if (!room) return;
    // Fewer players means fewer votes needed: the votes may now decide the round.
    const removed = removePlayer(room, playerId);
    const next = removed && resolveVotes(removed);
    if (next) {
      rooms.set(roomCode, next);
      broadcast(next);
    } else {
      rooms.delete(roomCode);
    }
  }

  /** Runs a room change for the sender; on success stores it and tells everyone. */
  function applyToRoom<E extends string>(
    socket: SpySocket,
    change: (room: Room, playerId: string) => { ok: true; room: Room } | { ok: false; error: E },
  ): { ok: true } | { ok: false; error: E | 'NOT_IN_ROOM' } {
    const { roomCode, playerId } = socket.data;
    const room = roomCode ? rooms.get(roomCode) : undefined;
    if (!room || !playerId) return { ok: false, error: 'NOT_IN_ROOM' };

    const result = change(room, playerId);
    if (!result.ok) return result;
    rooms.set(room.code, result.room);
    broadcast(result.room);
    return { ok: true };
  }

  nsp.on('connection', (socket) => {
    socket.on('room:create', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const name = normalizeName(asString(payload?.name));
      if (!name) return ack({ ok: false, error: 'INVALID_NAME' });

      leave(socket);
      const host = { id: randomUUID(), name };
      const code = generateRoomCode((c) => rooms.has(c));
      ack(enter(socket, createRoom(code, host, defaultSettings(catalog)), host.id));
    });

    socket.on('room:join', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const name = normalizeName(asString(payload?.name));
      if (!name) return ack({ ok: false, error: 'INVALID_NAME' });
      const code = normalizeRoomCode(asString(payload?.code));
      if (!isValidRoomCode(code)) return ack({ ok: false, error: 'INVALID_CODE' });

      leave(socket);
      const room = rooms.get(code);
      if (!room) return ack({ ok: false, error: 'ROOM_NOT_FOUND' });

      const player = { id: randomUUID(), name };
      const result = addPlayer(room, player);
      if (!result.ok) return ack(result);
      ack(enter(socket, result.room, player.id));
    });

    socket.on('room:updateSettings', (patch, ack) => {
      if (typeof ack !== 'function') return;
      ack(applyToRoom(socket, (room, playerId) => updateSettings(room, playerId, patch, catalog)));
    });

    socket.on('game:start', (ack) => {
      if (typeof ack !== 'function') return;
      ack(applyToRoom(socket, (room, playerId) => startRound(room, playerId, catalog, Date.now())));
    });

    socket.on('game:vote', (payload, ack) => {
      if (typeof ack !== 'function') return;
      ack(applyToRoom(socket, (room, playerId) => castVote(room, playerId, payload?.suspectId)));
    });

    socket.on('game:guess', (payload, ack) => {
      if (typeof ack !== 'function') return;
      ack(applyToRoom(socket, (room, playerId) => guessLocation(room, playerId, payload?.location)));
    });

    socket.on('game:end', (ack) => {
      if (typeof ack !== 'function') return;
      ack(applyToRoom(socket, endRound));
    });

    socket.on('game:toLobby', (ack) => {
      if (typeof ack !== 'function') return;
      ack(applyToRoom(socket, backToLobby));
    });

    socket.on('clock:sync', (ack) => {
      if (typeof ack === 'function') ack(Date.now());
    });

    socket.on('room:leave', () => leave(socket));
    // Reconnecting after a phone lock comes later (Stage 2); for now a lost
    // connection means leaving the room.
    socket.on('disconnect', () => leave(socket));
  });
}
