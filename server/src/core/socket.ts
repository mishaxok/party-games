// Socket.IO for the rooms of every game: turns events into calls of the pure functions (rooms.ts, game.ts), keeps
// the rooms in memory, sends everybody their own copy and minds the time.
//
// A player is not the same thing as a connection. A phone that gets locked
// loses its connection, then comes back on a new one with 'room:resume'.
// So the server remembers which connection currently plays for which player,
// and only drops a player who stayed offline for RECONNECT_GRACE_MS.
import { randomUUID } from 'node:crypto';
import type { Namespace, Server, Socket } from 'socket.io';
import {
  RECONNECT_GRACE_MS,
  ROOMS_NAMESPACE,
  type Artwork,
  type EnterResult,
  type PackLang,
  type PhotoErrorCode,
  type RoomClientToServerEvents,
  type RoomServerToClientEvents,
  type RoomViewOf,
  type SavedSession,
} from '@party/shared';
import type { CompanyStore } from '../companies/store.js';
import { addressOf, type Guard } from '../guard.js';
import { parseLang } from '../localText.js';
import { silentLogger, type Logger } from '../logger.js';
import type { Metrics } from '../metrics.js';
import { hashOwnerToken, isOwnerToken, newOwnerToken } from '../owner.js';
import type { PackStore } from '../packs/store.js';
import { createPhotoStore, type PhotoStore } from '../photos/store.js';
import {
  asHost,
  contextOf,
  entryOf,
  leaveRoom,
  bringGame,
  momentOf,
  putAside,
  phaseOf,
  play,
  startGame,
  tellGame,
  welcome,
  viewOf,
  withSlot,
  type AnyGame,
  type GameAside,
} from './game.js';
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
  setConnected,
  setLang,
  unpinRoom,
  type AnyGameSlot,
  type GameSlot,
  type Room,
} from './rooms.js';

/** What the server remembers about each connection. */
interface SocketData {
  roomCode?: string;
  playerId?: string;
}

// What exactly a game sends is checked where the game is defined (GameDefinition); here any will do.
type AnyRoomView = RoomViewOf<{ id: string }>;
type Events = RoomClientToServerEvents<AnyRoomView, object, object, unknown, string>;
type RoomsNamespace = Namespace<Events, RoomServerToClientEvents<AnyRoomView>, object, SocketData>;
type PlayerSocket = Socket<Events, RoomServerToClientEvents<AnyRoomView>, object, SocketData>;
type EnterRoomResult = EnterResult<AnyRoomView, object>;

// Every game has its own slot, and only the game itself looks into it.
// (A room and its game always come from the same place: gameIn.)
type GameRoom = Room<GameSlot<any, any, any>>;

export interface RoomServerOptions {
  /** Override for tests; defaults to RECONNECT_GRACE_MS. */
  reconnectGraceMs?: number;
  /** Room events (codes and counts only, never names). Silent by default. */
  log?: Logger;
  /** Where hosts' own packs are looked up (room:addPack). Without it, only built-in content. */
  packs?: PackStore;
  /** Counts errors for /metrics on the internal port. */
  metrics?: Pick<Metrics, 'error'>;
  /** Override for tests: with less space. */
  photos?: PhotoStore;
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

/** What the rest of the server may know about the rooms: no secrets, just numbers. */
export interface RoomStats {
  /** Rooms that still exist (empty rooms are removed). */
  rooms: () => number;
  /** Rooms where a round is being played right now. */
  roundsInProgress: () => number;
  /** Players with a live connection (a player who lost connection keeps their place, but isn't counted). */
  playersOnline: () => number;
}

/** What photos/http.ts needs of the rooms. The session is as the phone sent it. */
export interface RoomPhotos {
  isPlayer: (session: SavedSession) => boolean;
  addPhoto: (session: SavedSession, photo: Buffer) => { ok: true; id: string } | { ok: false; error: PhotoErrorCode };
  photo: (session: SavedSession, id: string) => Buffer | undefined;
  drawing: (session: SavedSession, id: string) => Artwork | null;
}

export interface RoomServer extends RoomStats, RoomPhotos {
  /** Tells every connected phone that the server is about to stop (SIGTERM, a deploy). */
  announceRestart: () => void;
}

/** setTimeout can't wait longer (about 24 days). */
const LONGEST_WAIT_MS = 2 ** 31 - 1;

export function registerRooms(
  io: Server,
  games: readonly AnyGame[],
  /** The game (its id) of a company whose last one is not known: pinned before the database kept it. */
  companyGameId: string,
  /** Pinned rooms (room:pin); their codes are never given to new rooms. */
  companies: CompanyStore,
  options: RoomServerOptions = {},
): RoomServer {
  const byId = new Map(games.map((game) => [game.info.id, game]));
  const found = byId.get(companyGameId);
  if (!found) throw new Error(`No game "${companyGameId}"`);
  const companyGame: AnyGame = found;
  const nsp = io.of(ROOMS_NAMESPACE) as unknown as RoomsNamespace;
  const graceMs = options.reconnectGraceMs ?? RECONNECT_GRACE_MS;
  const log = options.log ?? silentLogger;
  const logs = new Map(games.map((game) => [game.info.id, log.child({ game: game.info.id })]));
  const guard = options.guard;
  const rooms = new Map<string, GameRoom>();
  const photos = options.photos ?? createPhotoStore();
  /** room code -> the game it plays. */
  const roomGames = new Map<string, AnyGame>();
  /** room code -> the games it has left for others, by id: it may come back to them. */
  const gamesAside = new Map<string, Map<string, GameAside>>();
  const gameIn = (code: string) => roomGames.get(code)!;
  const logOf = (code: string) => logs.get(gameIn(code).info.id)!;
  const view = (room: GameRoom, playerId: string) => viewOf(gameIn(room.code), room, playerId, Date.now());
  /** room code -> the deadline its game waits for (or has already been told about). */
  const clocks = new Map<string, { deadline: number; timer?: ReturnType<typeof setTimeout> }>();
  /** player id -> the connection that currently plays for them. */
  const activeSocket = new Map<string, PlayerSocket>();
  /** player id -> pending removal of a player who went offline. */
  const dropTimers = new Map<string, ReturnType<typeof setTimeout>>();
  /** Players offline for longer than that, whose places the game still keeps (keepsPlaces). */
  const overdue = new Set<string>();

  /**
   * Sends the room to everyone in it. Each player gets a personal copy with
   * only their own card, in their language, so secrets never reach the wrong phone.
   */
  function broadcast(room: GameRoom): void {
    for (const player of room.players) {
      const socket = activeSocket.get(player.id);
      if (socket?.data.roomCode === room.code) socket.emit('room:state', view(room, player.id));
    }
  }

  /** A new room, or a company's room that opens again. */
  function open(game: AnyGame, room: GameRoom): void {
    roomGames.set(room.code, game);
    save(room);
  }

  function save(room: GameRoom, quiet = false): void {
    const before = rooms.get(room.code);
    const log = logOf(room.code);
    if (before) gameIn(room.code).onChange?.(momentOf(before), momentOf(room), { log, now: Date.now() });
    else log.info({ room: room.code, company: room.company !== null }, 'room created');
    rememberGame(before, room);
    rooms.set(room.code, room);
    dropPhotos(room);
    if (!quiet) broadcast(room);
    watchDeadline(room);
    dropOverdue(room.code); // the game may have just ended, and with it the reason to keep places
  }

  /** Those the game no longer needs. */
  function dropPhotos({ code, game }: GameRoom): void {
    photos.keepOnly(code, gameIn(code).photos?.needed(game) ?? []);
  }

  function roomOf({ code, playerId, sessionToken }: SavedSession): GameRoom | undefined {
    const room = rooms.get(code);
    return room && findSession(room, playerId, sessionToken) && room;
  }

  function addPhoto(session: SavedSession, photo: Buffer): ReturnType<RoomPhotos['addPhoto']> {
    const room = roomOf(session);
    if (!room) return { ok: false, error: 'UNAUTHORIZED' };
    const game = gameIn(room.code);
    if (!game.photos) return { ok: false, error: 'NOT_NOW' };
    const id = photos.add(room.code, photo);
    if (id === null) return { ok: false, error: 'NO_ROOM_LEFT' };
    const taken = withSlot(room, game.photos.take(room.game, session.playerId, id, contextOf(room, Date.now())));
    if (!taken.ok) {
      dropPhotos(room);
      return { ok: false, error: 'NOT_NOW' };
    }
    save(taken.room, taken.quiet);
    return { ok: true, id };
  }

  function closeRoom(code: string): void {
    rooms.delete(code);
    photos.keepOnly(code, []);
    gamesAside.delete(code);
    stopClock(code);
    logOf(code).info({ room: code }, 'room closed');
    roomGames.delete(code);
  }

  /**
   * The room plays another game. Not through `save`: neither game may be shown the slot of the other
   * (`onChange`). The game left behind keeps its settings and memory until the room closes.
   */
  function switchGame(room: GameRoom, game: AnyGame): void {
    const { code } = room;
    const from = gameIn(code).info.id;
    const aside = gamesAside.get(code) ?? new Map<string, GameAside>();
    aside.set(from, putAside(room));
    const lang = room.players.find(({ id }) => id === room.hostId)?.lang ?? 'ru';
    const fresh = () => (room.company ? savedSlot(game, code, room.company.ownerTokenHash, lang) : game.newSlot(lang));
    const next = bringGame(game, room, aside.get(game.info.id), fresh, Date.now());
    aside.delete(game.info.id);
    gamesAside.set(code, aside);
    stopClock(code);
    roomGames.set(code, game);
    rooms.set(code, next);
    dropPhotos(next);
    if (next.company) saveGame(code, game, next.game);
    logOf(code).info({ room: code, from }, 'game switched');
    for (const player of next.players) {
      const socket = activeSocket.get(player.id);
      if (socket?.data.roomCode === code) socket.emit('room:game', { room: view(next, player.id), catalog: game.catalog(player.lang) });
    }
    watchDeadline(next);
  }

  function stopClock(code: string): void {
    clearTimeout(clocks.get(code)?.timer);
    clocks.delete(code);
  }

  /** Sets the room's one timer to the game's deadline, if it has changed. */
  function watchDeadline(room: GameRoom): void {
    const deadline = gameIn(room.code).deadline(room.game, contextOf(room, Date.now()));
    const clock = clocks.get(room.code);
    if (clock?.deadline === deadline) return; // already waiting for it, or the game has been told
    stopClock(room.code);
    if (deadline !== null) waitFor(room.code, deadline);
  }

  function waitFor(code: string, deadline: number): void {
    const wait = Math.min(Math.max(deadline - Date.now(), 0), LONGEST_WAIT_MS);
    const timer = setTimeout(() => {
      const room = rooms.get(code);
      if (!room) return;
      const game = gameIn(code);
      const now = Date.now();
      if (now < deadline) return waitFor(code, deadline); // a timer may be a little early
      if (game.deadline(room.game, contextOf(room, now)) !== deadline) return watchDeadline(room);
      clocks.set(code, { deadline }); // told: not again for the same deadline
      save(tellGame(game, room, { type: 'timeout' }, now));
    }, wait);
    timer.unref();
    clocks.set(code, { deadline, timer });
  }

  /**
   * A company's room: its settings and what its game keeps go to the database whenever they change,
   * and when the room is pinned or opens again, so that it opens with them next time (savedSlot).
   */
  function rememberGame(before: GameRoom | undefined, after: GameRoom): void {
    if (!after.company) return;
    const game = gameIn(after.code);
    if (!before?.company) return saveGame(after.code, game, after.game);
    if (before.game.settings !== after.game.settings) saveSettings(after.code, game.info.id, after.game);
    if (before.game.memory !== after.game.memory) saveMemory(after.code, game, after.game);
  }

  function saveGame(code: string, game: AnyGame, slot: AnyGameSlot): void {
    saveSettings(code, game.info.id, slot);
    saveMemory(code, game, slot);
  }

  function saveMemory(code: string, game: AnyGame, slot: AnyGameSlot): void {
    if (!game.toKeep) return;
    try {
      companies.saveMemory(code, game.info.id, game.toKeep(slot.memory));
    } catch (error) {
      // The game goes on: something may be shown again next time.
      logOf(code).error({ err: error, room: code }, 'memory not saved');
      options.metrics?.error('memory_not_saved');
    }
  }

  /** The company's room plays this game now, with these settings. */
  function saveSettings(code: string, gameId: string, slot: AnyGameSlot): void {
    try {
      companies.saveSettings(code, gameId, slot.settings as object);
    } catch (error) {
      // The game goes on: the room just opens with older settings next time.
      logOf(code).error({ err: error, room: code }, 'settings not saved');
      options.metrics?.error('settings_not_saved');
    }
  }

  /** The game as the company has it: with its saved settings, its owner's packs among them, and what the game has kept. */
  function savedSlot(game: AnyGame, code: string, ownerTokenHash: string, lang: PackLang): AnyGameSlot {
    const { id } = game.info;
    return game.restoreSlot(companies.settingsOf(code, id), options.packs?.listOwnedByHash(ownerTokenHash) ?? [], companies.memoryOf(code, id), lang);
  }

  function cancelDrop(playerId: string): void {
    clearTimeout(dropTimers.get(playerId));
    dropTimers.delete(playerId);
    overdue.delete(playerId);
  }

  /** Makes `socket` the one connection that plays for `playerId`. */
  function attach(socket: PlayerSocket, roomCode: string, playerId: string): void {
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
  function detach(socket: PlayerSocket): { roomCode: string; playerId: string } | null {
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
    const next = leaveRoom(gameIn(roomCode), room, playerId, Date.now());
    if (next) save(next);
    else closeRoom(roomCode);
  }

  /**
   * Takes out everybody who has been offline too long, unless the game keeps their places: while
   * it is played and somebody is here, or has only just gone.
   */
  function dropOverdue(roomCode: string): void {
    const room = rooms.get(roomCode);
    const gone = room?.players.find((p) => overdue.has(p.id));
    if (!room || !gone) return;
    const game = gameIn(roomCode);
    const kept =
      game.keepsPlaces?.(room.game) && phaseOf(game, room) === 'playing' && room.players.some((p) => !overdue.has(p.id));
    if (kept) return;
    removeFromRoom(roomCode, gone.id);
    dropOverdue(roomCode);
  }

  /** The socket leaves its room on purpose (button, or entering another room). */
  function leave(socket: PlayerSocket): void {
    const left = detach(socket);
    if (left) removeFromRoom(left.roomCode, left.playerId);
  }

  function entered(room: GameRoom, playerId: string): EnterRoomResult {
    const player = room.players.find((p) => p.id === playerId)!;
    return {
      ok: true,
      playerId,
      sessionToken: player.token,
      room: view(room, playerId),
      catalog: gameIn(room.code).catalog(player.lang),
    };
  }

  /**
   * A new player comes into the room with this code: joins it, or, if nobody is in a company's
   * room, opens it again with the game it played last (savedSlot); whoever comes first is the host
   * until the owner comes. For room:join, and for room:resume when the place is gone.
   * The name and code are already checked; the language and the owner token are whatever the client sent.
   */
  function enterRoom(
    socket: PlayerSocket,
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
      const game = byId.get(company.lastGame ?? '') ?? companyGame;
      const opened = welcome(
        game,
        createRoom(
          code,
          player,
          savedSlot(game, code, company.ownerTokenHash, player.lang),
          { name: company.name, ownerTokenHash: company.ownerTokenHash },
          isOwner(company, ownerToken),
        ),
        player.id,
        Date.now(),
      );
      attach(socket, code, player.id);
      open(game, opened);
      return entered(opened, player.id);
    }

    const result = addPlayer(room, player, entryOf(gameIn(code), room), isOwner(room.company, ownerToken));
    if (!result.ok) return result;
    const joined = welcome(gameIn(code), result.room, player.id, Date.now());
    attach(socket, code, player.id);
    save(joined);
    return entered(joined, player.id);
  }

  /** Runs a room change for the sender; on success stores it and tells everyone. */
  function applyToRoom<E extends string>(
    socket: PlayerSocket,
    change: (room: GameRoom, playerId: string, game: AnyGame) => { ok: true; room: GameRoom; quiet?: boolean } | { ok: false; error: E },
  ): { ok: true } | { ok: false; error: E | 'NOT_IN_ROOM' } {
    const { roomCode, playerId } = socket.data;
    const room = roomCode ? rooms.get(roomCode) : undefined;
    if (!room || !playerId) return { ok: false, error: 'NOT_IN_ROOM' };

    const result = change(room, playerId, gameIn(room.code));
    if (!result.ok) return result;
    save(result.room, result.quiet);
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
      const game = byId.get(asString(payload?.game));
      if (!game) return ack({ ok: false, error: 'UNKNOWN_GAME' });

      if (guard && !guard.mayCreateRoom(address)) return ack({ ok: false, error: 'TOO_MANY_TRIES' });
      if (guard && rooms.size >= guard.limits.rooms) return ack({ ok: false, error: 'SERVER_FULL' });

      leave(socket);
      const host = newPlayer(randomUUID(), name, randomUUID(), parseLang(payload?.lang));
      // A company's code stays theirs even while its room is closed.
      const code = generateRoomCode((c) => rooms.has(c) || companies.get(c) !== undefined);
      const room = welcome(game, createRoom(code, host, game.newSlot(host.lang)), host.id, Date.now());
      attach(socket, code, host.id);
      open(game, room);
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
          if (result.ok) logOf(code).info({ room: code }, 'came back into a company room as a new player');
          return ack(result);
        }
        guard?.wrongCode(address);
        return ack({ ok: false, error: room ? 'SESSION_NOT_FOUND' : 'ROOM_NOT_FOUND' });
      }

      if (socket.data.playerId !== player.id) leave(socket);
      attach(socket, code, player.id);
      const here = setLang(setConnected(room, player.id, true, Date.now()), player.id, parseLang(payload?.lang));
      // Not when a second tab takes over from the first: the player was here all along.
      const wasOffline = player.offlineSince !== null;
      const next = wasOffline ? tellGame(gameIn(code), here, { type: 'playerReturned', playerId: player.id }, Date.now()) : here;
      save(next);
      ack(entered(next, player.id));
    });

    socket.on('player:setLang', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const lang = parseLang(payload?.lang);
      const result = applyToRoom(socket, (room, playerId) => ({ ok: true, room: setLang(room, playerId, lang) }));
      ack(result.ok ? { ok: true, catalog: gameIn(socket.data.roomCode!).catalog(lang) } : { ok: false, error: 'NOT_IN_ROOM' });
    });

    socket.on('room:updateSettings', (patch, ack) => {
      if (typeof ack !== 'function') return;
      ack(
        applyToRoom(socket, (room, playerId, game) =>
          asHost(room, playerId, () => game.changeSettings(room.game, patch, contextOf(room, Date.now()))),
        ),
      );
    });

    socket.on('room:addPack', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const packId = asString(payload?.packId);
      const ownerToken = asString(payload?.ownerToken);
      // Only the owner's token finds the pack: knowing its id is not enough.
      const pack = ownerToken ? options.packs?.listOwned(ownerToken).find((p) => p.id === packId) : undefined;
      if (!pack) return ack({ ok: false, error: 'PACK_NOT_FOUND' });
      const result = applyToRoom(socket, (room, playerId, game) =>
        asHost(
          room,
          playerId,
          () => game.addPack?.(room.game, pack, contextOf(room, Date.now())) ?? { ok: false, error: 'PACK_NOT_FOUND' as const },
        ),
      );
      if (result.ok) logOf(socket.data.roomCode!).info({ room: socket.data.roomCode, type: pack.type, items: pack.items.length }, 'pack added to room');
      ack(result);
    });

    socket.on('room:setGame', (payload, ack) => {
      if (typeof ack !== 'function') return;
      const { roomCode, playerId } = socket.data;
      const room = roomCode ? rooms.get(roomCode) : undefined;
      if (!room || !playerId) return ack({ ok: false, error: 'NOT_IN_ROOM' });
      if (room.hostId !== playerId) return ack({ ok: false, error: 'NOT_HOST' });
      const game = byId.get(asString(payload?.game));
      if (!game) return ack({ ok: false, error: 'UNKNOWN_GAME' });
      const current = gameIn(room.code);
      if (game === current) return ack({ ok: true });
      if (phaseOf(current, room) === 'playing') return ack({ ok: false, error: 'GAME_IN_PROGRESS' });
      switchGame(room, game);
      ack({ ok: true });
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
      logOf(room.code).info({ room: room.code }, 'room pinned as a company');
      // The games the room has left are the company's too; the one it plays is saved after them, as the last.
      for (const [id, { slot }] of gamesAside.get(room.code) ?? []) saveGame(room.code, byId.get(id)!, slot);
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
      logOf(room.code).info({ room: room.code }, 'company deleted');
      save(unpinned.room);
      ack({ ok: true });
    });

    socket.on('game:start', (ack) => {
      if (typeof ack !== 'function') return;
      ack(applyToRoom(socket, (room, playerId, game) => startGame(game, room, playerId, Date.now())));
    });

    socket.on('game:action', (action, ack) => {
      if (typeof ack !== 'function') return;
      const data = typeof action === 'object' && action !== null ? (action as Record<string, unknown>) : {};
      ack(
        applyToRoom(socket, (room, playerId, game) => {
          const move = game.parseMove(data);
          if (move === null) return { ok: false, error: 'INVALID_ACTION' };
          return play(game, room, playerId, move, Date.now());
        }),
      );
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
      const { playerId } = lost;
      const offline = setConnected(room, playerId, false, Date.now());
      save(tellGame(gameIn(room.code), offline, { type: 'playerOffline', playerId }, Date.now()));
      const timer = setTimeout(() => {
        overdue.add(playerId);
        dropOverdue(lost.roomCode);
      }, graceMs);
      timer.unref(); // a pending removal must not keep the process alive
      dropTimers.set(playerId, timer);
    });
  });

  return {
    isPlayer: (session) => roomOf(session) !== undefined,
    addPhoto,
    photo: (session, id) => (roomOf(session) ? photos.get(session.code, id) : undefined),
    drawing: (session, id) => {
      const room = roomOf(session);
      return (room && gameIn(room.code).drawing?.(room.game, id, session.playerId)) ?? null;
    },
    announceRestart: () => void nsp.emit('server:restarting'),
    rooms: () => rooms.size,
    roundsInProgress: () => [...rooms.values()].filter((r) => phaseOf(gameIn(r.code), r) === 'playing').length,
    playersOnline: () =>
      [...rooms.values()].reduce((sum, r) => sum + r.players.filter((p) => p.offlineSince === null).length, 0),
  };
}
