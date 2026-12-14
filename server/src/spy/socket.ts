// Socket.IO glue for the "Spy" game: turns events into calls of the pure
// functions from rooms.ts and keeps the rooms in memory.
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

  function broadcast(room: Room): void {
    nsp.to(room.code).emit('room:state', toRoomView(room));
  }

  function enter(socket: SpySocket, room: Room, playerId: string): EnterRoomResult {
    rooms.set(room.code, room);
    socket.data.roomCode = room.code;
    socket.data.playerId = playerId;
    void socket.join(room.code);
    broadcast(room);
    return { ok: true, playerId, room: toRoomView(room), locationSets };
  }

  function leave(socket: SpySocket): void {
    const { roomCode, playerId } = socket.data;
    if (!roomCode || !playerId) return;

    socket.data = {};
    void socket.leave(roomCode);

    const room = rooms.get(roomCode);
    if (!room) return;
    const next = removePlayer(room, playerId);
    if (next) {
      rooms.set(roomCode, next);
      broadcast(next);
    } else {
      rooms.delete(roomCode);
    }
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
      const { roomCode, playerId } = socket.data;
      const room = roomCode ? rooms.get(roomCode) : undefined;
      if (!room || !playerId) return ack({ ok: false, error: 'NOT_IN_ROOM' });

      const result = updateSettings(room, playerId, patch, catalog);
      if (!result.ok) return ack(result);
      rooms.set(room.code, result.room);
      broadcast(result.room);
      ack({ ok: true });
    });

    socket.on('room:leave', () => leave(socket));
    // Reconnecting after a phone lock comes later (Stage 2); for now a lost
    // connection means leaving the room.
    socket.on('disconnect', () => leave(socket));
  });
}
