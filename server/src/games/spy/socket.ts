// Socket.IO glue for the "Spy" game: turns events into calls of the pure
// functions from core/rooms.ts and settings.ts / game.ts here, and keeps the rooms in memory.
//
// A player is not the same thing as a connection. A phone that gets locked
// loses its connection, then comes back on a new one with 'room:resume'.
// So the server remembers which connection currently plays for which player,
// and only drops a player who stayed offline for RECONNECT_GRACE_MS.
import { randomUUID } from 'node:crypto';
import type { Namespace, Server, Socket } from 'socket.io';
import {
  RECONNECT_GRACE_MS,
  SPY_NAMESPACE,
  type EnterRoomResult,
  type PackLang,
  type SpyClientToServerEvents,
  type SpyServerToClientEvents,
} from '@party/shared';
import {
  addPlayer,
  createRoom,
  findSession,
  generateRoomCode,
  isValidRoomCode,
  newPlayer,
  normalizeName,
  normalizeRoomCode,
  pinRoom,
  removePlayer,
  unpinRoom,
  setConnected,
  setLang,
} from '../../core/rooms.js';
import type { CompanyStore } from '../../companies/store.js';
import { parseLang } from '../../localText.js';
import { addressOf, type Guard } from '../../guard.js';
import { silentLogger, type Logger } from '../../logger.js';
import type { Metrics } from '../../metrics.js';
import { hashOwnerToken, isOwnerToken, newOwnerToken } from '../../owner.js';
import type { PackStore } from '../../packs/store.js';
import { roundRecord } from '../../stats/record.js';
import type { StatsStore } from '../../stats/store.js';
import { toLocationSetInfo, toWordSetInfo, type SpyCatalog } from './content.js';
import {
  answerQuestion,
  askQuestion,
  backToLobby,
  castVote,
  endRound,
  guessSecret,
  passTurn,
  playerLeft,
  startRound,
} from './game.js';
import { newSpySlot, phaseOf, resultOf, roundOf, spyEntry, toRoomView, type SpyRoom } from './rooms.js';
import { addCustomSet, defaultSettings, restoreSettings, toCustomSet, updateSettings } from './settings.js';

/** What the server remembers about each connection. */
interface SpySocketData {
  roomCode?: string;
  playerId?: string;
}

type SpyNamespace = Namespace<SpyClientToServerEvents, SpyServerToClientEvents, object, SpySocketData>;
type SpySocket = Socket<SpyClientToServerEvents, SpyServerToClientEvents, object, SpySocketData>;

export interface SpyOptions {
  /** Override for tests; defaults to RECONNECT_GRACE_MS. */
  reconnectGraceMs?: number;
  /** Room and round events (codes and counts only, never names). Silent by default. */
  log?: Logger;
  /** Where hosts' own packs are looked up (room:addPack). Without it, only built-in sets. */
  packs?: PackStore;
  /** Where the finished rounds of companies are written. Without it, nothing is. */
  stats?: StatsStore;
  /** Counters for /metrics on the internal port. Without them, nothing is counted. */
  metrics?: Metrics;
  /** The limits against abuse. Without it (tests), there are none. */
  guard?: Guard;
}

/** Does the token (as the client sent it: anything) belong to the company's owner? */
function isOwner(company: { ownerTokenHash: string } | null | undefined, token: unknown): boolean {
  return !!company && isOwnerToken(token) && hashOwnerToken(token) === company.ownerTokenHash;
}

/** Clients are not trusted: payloads may be anything. */
function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** What the rest of the server may know about the game: no secrets, just numbers. */
export interface SpyStats {
  /** Rooms that still exist (empty rooms are removed). */
  rooms: () => number;
  /** Rooms where a round is being played right now. */
  roundsInProgress: () => number;
  /** Players with a live connection (a player who lost connection keeps their place, but isn't counted). */
  playersOnline: () => number;
}

export interface SpyGame extends SpyStats {
  /** Tells every connected phone that the server is about to stop (SIGTERM, a deploy). */
  announceRestart: () => void;
}

export function registerSpy(
  io: Server,
  catalog: SpyCatalog,
  /** Pinned rooms (room:pin); their codes are never given to new rooms. */
  companies: CompanyStore,
  options: SpyOptions = {},
): SpyGame {
  const nsp = io.of(SPY_NAMESPACE) as unknown as SpyNamespace;
  const graceMs = options.reconnectGraceMs ?? RECONNECT_GRACE_MS;
  const log = (options.log ?? silentLogger).child({ game: 'spy' });
  const guard = options.guard;
  const rooms = new Map<string, SpyRoom>();
  /** player id -> the connection that currently plays for them. */
  const activeSocket = new Map<string, SpySocket>();
  /** player id -> pending removal of a player who went offline. */
  const dropTimers = new Map<string, ReturnType<typeof setTimeout>>();

  /**
   * Sends the room to everyone in it. Each player gets a personal copy with
   * only their own card, in their language, so secrets never reach the wrong phone.
   */
  function broadcast(room: SpyRoom): void {
    for (const player of room.players) {
      const socket = activeSocket.get(player.id);
      if (socket?.data.roomCode === room.code) socket.emit('room:state', toRoomView(room, player.id));
    }
  }

  function save(room: SpyRoom): void {
    const before = rooms.get(room.code);
    reportChange(before, room);
    if (before) record(before, room);
    rememberSettings(before, room);
    rooms.set(room.code, room);
    broadcast(room);
  }

  /** A company's round has just finished: its statistics go to the database. */
  function record(before: SpyRoom, after: SpyRoom): void {
    const finished = options.stats && roundRecord(before, after, Date.now());
    if (!finished) return;
    try {
      const roundId = options.stats!.saveRound(finished);
      log.info({ room: after.code, roundId }, 'round saved');
    } catch (error) {
      // The game goes on: a lost round in the statistics is better than a stuck room.
      log.error({ err: error, room: after.code }, 'round not saved');
      options.metrics?.error('round_not_saved');
    }
  }

  /**
   * A company's room: its settings go to the database whenever they change, and when the room
   * is pinned or opens again, so that it opens with them next time (restoreSettings).
   */
  function rememberSettings(before: SpyRoom | undefined, after: SpyRoom): void {
    if (!after.company) return;
    if (before?.company && before.game.settings === after.game.settings) return;
    try {
      companies.saveSettings(after.code, after.game.settings);
    } catch (error) {
      // The game goes on: the room just opens with older settings next time.
      log.error({ err: error, room: after.code }, 'settings not saved');
      options.metrics?.error('settings_not_saved');
    }
  }

  /**
   * Logs and counts (metrics) what happened to a room between two states. Only the room
   * code, counts and outcome kinds: names, tokens, the location and guesses stay out of
   * the logs. The metrics get no room code either, only the mode and the winner.
   */
  function reportChange(before: SpyRoom | undefined, after: SpyRoom): void {
    const room = after.code;
    if (!before) {
      log.info({ room, company: after.company !== null }, 'room created');
      return;
    }
    const from = phaseOf(before);
    const to = phaseOf(after);
    if (from === to) return;
    const result = resultOf(after);
    if (to === 'playing') {
      const { settings, memory } = after.game;
      log.info(
        { room, round: memory.roundNumber, players: after.players.length, mode: settings.mode, difficulty: settings.difficulty },
        'round started',
      );
      options.metrics?.roundStarted(settings.mode);
    } else if (result) {
      const { winner, outcome } = result;
      const turns = roundOf(before)?.turns.length ?? 0;
      log.info({ room, round: result.roundNumber, winner, outcome: outcome.kind, turns }, 'round finished');
      options.metrics?.roundFinished(result.mode, winner);
    } else if (from === 'playing') {
      log.info({ room, players: after.players.length }, 'round aborted');
    }
  }

  function cancelDrop(playerId: string): void {
    clearTimeout(dropTimers.get(playerId));
    dropTimers.delete(playerId);
  }

  /** Makes `socket` the one connection that plays for `playerId`. */
  function attach(socket: SpySocket, roomCode: string, playerId: string): void {
    const previous = activeSocket.get(playerId);
    if (previous && previous !== socket) {
      // Same player, newer connection (another tab, or a half-dead one after a phone lock).
      previous.data = {};
      void previous.leave(roomCode);
      previous.emit('session:ended', 'replaced');
    }
    socket.data = { roomCode, playerId };
    void socket.join(roomCode);
    activeSocket.set(playerId, socket);
    cancelDrop(playerId);
  }

  /** Forgets the socket's player, if the socket still plays for them. Returns who it was. */
  function detach(socket: SpySocket): { roomCode: string; playerId: string } | null {
    const { roomCode, playerId } = socket.data;
    socket.data = {};
    if (!roomCode || !playerId) return null;
    void socket.leave(roomCode);
    if (activeSocket.get(playerId) !== socket) return null;
    activeSocket.delete(playerId);
    return { roomCode, playerId };
  }

  /** Takes the player out of the room for good. */
  function removeFromRoom(roomCode: string, playerId: string): void {
    cancelDrop(playerId);
    activeSocket.delete(playerId);
    const room = rooms.get(roomCode);
    if (!room) return;
    const removed = removePlayer(room, playerId);
    const next = removed && playerLeft(removed, playerId);
    if (next) save(next);
    else {
      rooms.delete(roomCode);
      log.info({ room: roomCode }, 'room closed');
    }
  }

  /** The socket leaves its room on purpose (button, or entering another room). */
  function leave(socket: SpySocket): void {
    const left = detach(socket);
    if (left) removeFromRoom(left.roomCode, left.playerId);
  }

  /** The built-in sets as a player reads them. */
  function builtInSets(lang: PackLang) {
    return { locationSets: toLocationSetInfo(catalog.sets, lang), wordSets: toWordSetInfo(catalog.wordSets, lang) };
  }

  function entered(room: SpyRoom, playerId: string): EnterRoomResult {
    const player = room.players.find((p) => p.id === playerId)!;
    return {
      ok: true,
      playerId,
      sessionToken: player.token,
      room: toRoomView(room, playerId),
      ...builtInSets(player.lang),
    };
  }

  /**
   * A new player comes into the room with this code: joins it, or, if nobody is in a company's
   * room, opens it again with its saved settings (and its owner's packs among them); whoever comes
   * first is the host until the owner comes. For room:join, and for room:resume when the place is gone.
   * The name and code are already checked; the language and the owner token are whatever the client sent.
   */
  function enterRoom(
    socket: SpySocket,
    code: string,
    name: string,
    { lang, ownerToken }: { lang?: unknown; ownerToken?: unknown },
  ): EnterRoomResult {
    leave(socket);
    const player = newPlayer(randomUUID(), name, randomUUID(), parseLang(lang));
    const room = rooms.get(code);
    if (!room) {
      const company = companies.get(code);
      if (!company) return { ok: false, error: 'ROOM_NOT_FOUND' };
      const ownerPacks = options.packs?.listOwnedByHash(company.ownerTokenHash).map(toCustomSet) ?? [];
      const { settings, customSets, customWordSets } = restoreSettings(company.settings, catalog, ownerPacks);
      const opened = createRoom(
        code,
        player,
        newSpySlot(settings, customSets, customWordSets),
        { name: company.name, ownerTokenHash: company.ownerTokenHash },
        isOwner(company, ownerToken),
      );
      attach(socket, code, player.id);
      save(opened);
      return entered(opened, player.id);
    }

    const result = addPlayer(room, player, spyEntry(room), isOwner(room.company, ownerToken));
    if (!result.ok) return result;
    attach(socket, code, player.id);
    save(result.room);
    return entered(result.room, player.id);
  }

  /** Runs a room change for the sender; on success stores it and tells everyone. */
  function applyToRoom<E extends string>(
    socket: SpySocket,
    change: (room: SpyRoom, playerId: string) => { ok: true; room: SpyRoom } | { ok: false; error: E },
  ): { ok: true } | { ok: false; error: E | 'NOT_IN_ROOM' } {
    const { roomCode, playerId } = socket.data;
    const room = roomCode ? rooms.get(roomCode) : undefined;
    if (!room || !playerId) return { ok: false, error: 'NOT_IN_ROOM' };

    const result = change(room, playerId);
    if (!result.ok) return result;
    save(result.room);
    return { ok: true };
  }

  nsp.on('connection', (socket) => {
    const address = addressOf(socket.handshake.headers, socket.handshake.address);

    // A phone sends a few messages a minute; hundreds a second are not a game.
    let windowStart = Date.now();
    let messages = 0;
    socket.use((_event, next) => {
      const time = Date.now();
      if (time - windowStart >= 5000) [windowStart, messages] = [time, 0];
      messages++;
      if (!guard || messages <= guard.limits.messages) return next();
      guard.report('messages');
      socket.disconnect(true);
    });

    socket.on('room:create', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const name = normalizeName(asString(payload?.name));
      if (!name) return ack({ ok: false, error: 'INVALID_NAME' });

      if (guard && !guard.mayCreateRoom(address)) return ack({ ok: false, error: 'TOO_MANY_TRIES' });
      if (guard && rooms.size >= guard.limits.rooms) return ack({ ok: false, error: 'SERVER_FULL' });

      leave(socket);
      const host = newPlayer(randomUUID(), name, randomUUID(), parseLang(payload?.lang));
      // A company's code stays theirs even while its room is closed.
      const code = generateRoomCode((c) => rooms.has(c) || companies.get(c) !== undefined);
      const room = createRoom(code, host, newSpySlot(defaultSettings(catalog)));
      attach(socket, code, host.id);
      save(room);
      ack(entered(room, host.id));
    });

    socket.on('room:join', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const name = normalizeName(asString(payload?.name));
      if (!name) return ack({ ok: false, error: 'INVALID_NAME' });
      const code = normalizeRoomCode(asString(payload?.code));
      if (!isValidRoomCode(code)) return ack({ ok: false, error: 'INVALID_CODE' });
      if (guard?.codesBlocked(address)) return ack({ ok: false, error: 'TOO_MANY_TRIES' });
      const result = enterRoom(socket, code, name, payload);
      if (!result.ok && result.error === 'ROOM_NOT_FOUND') guard?.wrongCode(address);
      ack(result);
    });

    socket.on('room:resume', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const code = normalizeRoomCode(asString(payload?.code));
      const room = rooms.get(code);
      const player = room && findSession(room, asString(payload?.playerId), asString(payload?.sessionToken));
      if (!room || !player) {
        // The answer tells whether the code exists, so it counts as a try, like room:join.
        if (guard?.codesBlocked(address)) return ack({ ok: false, error: 'TOO_MANY_TRIES' });
        // The place is gone: the server restarted (rooms live in memory), or the player was
        // offline too long. A company's code still works, so the phone comes in again by the
        // name it remembers, as a new player. An ordinary room is simply over.
        const name = normalizeName(asString(payload?.name));
        if (name && isValidRoomCode(code) && companies.get(code)) {
          const result = enterRoom(socket, code, name, payload);
          if (result.ok) log.info({ room: code }, 'came back into a company room as a new player');
          return ack(result);
        }
        guard?.wrongCode(address);
        return ack({ ok: false, error: room ? 'SESSION_NOT_FOUND' : 'ROOM_NOT_FOUND' });
      }

      if (socket.data.playerId !== player.id) leave(socket);
      attach(socket, code, player.id);
      const next = setLang(setConnected(room, player.id, true), player.id, parseLang(payload?.lang));
      save(next);
      ack(entered(next, player.id));
    });

    socket.on('player:setLang', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const lang = parseLang(payload?.lang);
      const result = applyToRoom(socket, (room, playerId) => ({ ok: true, room: setLang(room, playerId, lang) }));
      ack(result.ok ? { ok: true, ...builtInSets(lang) } : { ok: false, error: 'NOT_IN_ROOM' });
    });

    socket.on('room:updateSettings', (patch, ack) => {
      if (typeof ack !== 'function') return;
      ack(applyToRoom(socket, (room, playerId) => updateSettings(room, playerId, patch, catalog)));
    });

    socket.on('room:addPack', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const packId = asString(payload?.packId);
      const ownerToken = asString(payload?.ownerToken);
      // Only the owner's token finds the pack: knowing its id is not enough.
      const pack = ownerToken ? options.packs?.listOwned(ownerToken).find((p) => p.id === packId) : undefined;
      if (!pack) return ack({ ok: false, error: 'PACK_NOT_FOUND' });
      const custom = toCustomSet(pack);
      const result = applyToRoom(socket, (room, playerId) => addCustomSet(room, playerId, custom));
      if (result.ok) log.info({ room: socket.data.roomCode, type: pack.type, items: pack.items.length }, 'pack added to room');
      ack(result);
    });

    socket.on('room:pin', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const { roomCode, playerId } = socket.data;
      const room = roomCode ? rooms.get(roomCode) : undefined;
      if (!room || !playerId) return ack({ ok: false, error: 'NOT_IN_ROOM' });
      // The browser's owner token, the same as for its packs; a new one if it has none yet.
      const ownerToken = isOwnerToken(payload?.ownerToken) ? payload.ownerToken : newOwnerToken();
      const pinned = pinRoom(room, playerId, asString(payload?.name), hashOwnerToken(ownerToken));
      if (!pinned.ok) return ack(pinned);
      if (guard && !guard.mayPinCompany(address)) return ack({ ok: false, error: 'TOO_MANY_TRIES' });
      const company = pinned.room.company!;
      const stored = companies.create(ownerToken, room.code, company.name);
      // CODE_TAKEN can't happen (new rooms never get a company's code), but don't pin twice.
      if (!stored.ok) return ack({ ok: false, error: stored.error === 'CODE_TAKEN' ? 'ALREADY_PINNED' : stored.error });
      log.info({ room: room.code }, 'room pinned as a company');
      save(pinned.room);
      ack({ ok: true, ownerToken });
    });

    socket.on('company:delete', (ack) => {
      if (typeof ack !== 'function') return;
      const { roomCode, playerId } = socket.data;
      const room = roomCode ? rooms.get(roomCode) : undefined;
      if (!room || !playerId) return ack({ ok: false, error: 'NOT_IN_ROOM' });
      // Only the player who came in with the owner token (room.ownerId) gets past unpinRoom.
      const unpinned = unpinRoom(room, playerId);
      if (!unpinned.ok) return ack(unpinned);
      companies.remove(room.code, room.company!.ownerTokenHash);
      log.info({ room: room.code }, 'company deleted');
      save(unpinned.room);
      ack({ ok: true });
    });

    socket.on('game:start', (ack) => {
      if (typeof ack !== 'function') return;
      ack(applyToRoom(socket, (room, playerId) => startRound(room, playerId, catalog, Date.now())));
    });

    socket.on('game:ask', (payload, ack) => {
      if (typeof ack !== 'function') return;
      ack(applyToRoom(socket, (room, playerId) => passTurn(room, playerId, payload?.targetId, Date.now())));
    });

    // Online mode. The texts stay in the room's memory: never logged, never stored.
    socket.on('game:question', (payload, ack) => {
      if (typeof ack !== 'function') return;
      ack(
        applyToRoom(socket, (room, playerId) =>
          askQuestion(room, playerId, payload?.targetId, payload?.text, Date.now()),
        ),
      );
    });

    socket.on('game:answer', (payload, ack) => {
      if (typeof ack !== 'function') return;
      ack(applyToRoom(socket, (room, playerId) => answerQuestion(room, playerId, payload?.text, Date.now())));
    });

    socket.on('game:vote', (payload, ack) => {
      if (typeof ack !== 'function') return;
      ack(applyToRoom(socket, (room, playerId) => castVote(room, playerId, payload?.suspectId)));
    });

    socket.on('game:guess', (payload, ack) => {
      if (typeof ack !== 'function') return;
      ack(applyToRoom(socket, (room, playerId) => guessSecret(room, playerId, payload?.guess)));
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

    // A lost connection is not leaving: keep the place for a while.
    socket.on('disconnect', () => {
      const lost = detach(socket);
      if (!lost) return;
      const room = rooms.get(lost.roomCode);
      if (!room) return;
      save(setConnected(room, lost.playerId, false));
      const timer = setTimeout(() => removeFromRoom(lost.roomCode, lost.playerId), graceMs);
      timer.unref(); // a pending removal must not keep the process alive
      dropTimers.set(lost.playerId, timer);
    });
  });

  return {
    announceRestart: () => void nsp.emit('server:restarting'),
    rooms: () => rooms.size,
    roundsInProgress: () => [...rooms.values()].filter((r) => phaseOf(r) === 'playing').length,
    playersOnline: () =>
      [...rooms.values()].reduce((sum, r) => sum + r.players.filter((p) => p.connected).length, 0),
  };
}
