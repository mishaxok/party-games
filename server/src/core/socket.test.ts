// The core with a made-up game: what "Spy" can't show, as it has no deadlines and keeps no places.
import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { Server } from 'socket.io';
import { io as connect, type Socket } from 'socket.io-client';
import { createCompanyStore } from '../companies/store.js';
import { openDatabase } from '../db/database.js';
import type { GameAction, GameDefinition } from './game.js';
import type { GameSlot } from './rooms.js';
import { registerRooms, type RoomServer } from './socket.js';

const GRACE_MS = 80;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Move = { type: 'deadlineIn'; ms: number | null } | { type: 'touch' } | { type: 'quietDeadlineIn'; ms: number } | { type: 'finish' };
type Slot = GameSlot<object, object, { phase: 'playing' | 'results'; deadline: number | null }>;

/** Steps end when a player says; everything the core tells the game is written down. */
function clockGame(told: string[], options: { keepsPlaces: boolean; stuck?: boolean }, id = 'clock') {
  const playing = (slot: Slot, deadline: number | null): Slot => ({ ...slot, state: { phase: 'playing', deadline } });
  return {
    info: { id, path: `/${id}`, minPlayers: 1, maxPlayers: 5 },
    newSlot: () => ({ settings: {}, memory: {}, state: null }),
    restoreSlot: () => ({ settings: {}, memory: {}, state: null }),
    changeSettings: (slot) => ({ ok: true, slot }),
    catalog: () => ({}),
    canStart: () => ({ ok: true }),
    start: (slot) => playing(slot, null),
    parseMove({ type, ms }) {
      if (type === 'deadlineIn') return { type, ms: ms as number | null };
      if (type === 'quietDeadlineIn') return { type, ms: ms as number };
      return type === 'touch' || type === 'finish' ? { type } : null;
    },
    reduce(slot, action: GameAction<Move>, ctx) {
      if (action.type === 'player') {
        const { move } = action;
        if (move.type === 'finish') return { ok: true, slot: { ...slot, state: { phase: 'results', deadline: null } } };
        if (move.type === 'touch') return { ok: true, slot: { ...slot } };
        if (move.type === 'quietDeadlineIn') return { ok: true, slot: playing(slot, ctx.now + move.ms), quiet: true };
        return { ok: true, slot: playing(slot, move.ms === null ? null : ctx.now + move.ms) };
      }
      const player = 'playerId' in action ? ctx.players.find((p) => p.id === action.playerId) : undefined;
      const state = player ? (player.offlineSince === null ? 'here' : 'offline') : 'gone';
      told.push(action.type === 'timeout' ? 'timeout' : `${action.type}: ${player?.name ?? '?'} ${state}`);
      return { ok: true, slot: action.type === 'timeout' && !options.stuck ? playing(slot, null) : slot };
    },
    deadline: (slot) => slot.state?.deadline ?? null,
    phase: (state) => state.phase,
    lobbyView: () => ({ from: id }),
    view: () => ({}),
    keepsPlaces: () => options.keepsPlaces,
  } satisfies GameDefinition<Slot, Move, never, object, object, object>;
}

describe('the core over Socket.IO', () => {
  let io: Server;
  let http: HttpServer;
  let server: RoomServer;
  let told: string[];
  const clients: Socket[] = [];

  async function start(options: { keepsPlaces?: boolean; stuck?: boolean } = {}) {
    told = [];
    http = createServer();
    io = new Server(http);
    const game = clockGame(told, { keepsPlaces: false, ...options });
    const other = clockGame([], { keepsPlaces: false }, 'other');
    server = registerRooms(io, [game, other], 'clock', createCompanyStore(openDatabase(':memory:')), {
      reconnectGraceMs: GRACE_MS,
    });
    await new Promise<void>((resolve) => http.listen(0, resolve));
  }

  afterEach(async () => {
    clients.splice(0).forEach((client) => client.disconnect());
    await io.close();
  });

  interface Phone {
    socket: Socket;
    session: { code: string; playerId: string; sessionToken: string };
    names: string[];
  }

  function plug(): Socket {
    const { port } = http.address() as AddressInfo;
    const socket = connect(`http://localhost:${port}/rooms`, { transports: ['websocket'], forceNew: true });
    clients.push(socket);
    return socket;
  }

  async function enter(name: string, code?: string, game = 'clock'): Promise<Phone> {
    const socket = plug();
    const phone = { socket, names: [] as string[] };
    socket.on('room:state', (room) => (phone.names = room.players.map((p: { name: string }) => p.name)));
    const entered = await socket.emitWithAck(code ? 'room:join' : 'room:create', { name, code, game });
    if (!entered.ok) throw new Error(entered.error);
    const { playerId, sessionToken, room } = entered;
    return Object.assign(phone, { session: { code: room.code, playerId, sessionToken } });
  }

  /** Ann (the host), Bob and Carl; the game is on. */
  async function playing() {
    const ann = await enter('Ann');
    const bob = await enter('Bob', ann.session.code);
    const carl = await enter('Carl', ann.session.code);
    expect(await ann.socket.emitWithAck('game:start')).toEqual({ ok: true });
    return { ann, bob, carl };
  }

  const deadlineIn = (phone: Phone, ms: number | null) => phone.socket.emitWithAck('game:action', { type: 'deadlineIn', ms });

  describe('the deadline', () => {
    it('sends one timeout, and not before the time', async () => {
      await start();
      const { ann } = await playing();
      await deadlineIn(ann, 120);
      await sleep(60);
      expect(told).toEqual([]);
      await expect.poll(() => told).toEqual(['timeout']);
      await sleep(150);
      expect(told).toEqual(['timeout']);
    });

    it('forgets the old deadline when the game moves it or takes it away', async () => {
      await start();
      const { ann } = await playing();
      await deadlineIn(ann, 60);
      await deadlineIn(ann, 200);
      await sleep(120);
      expect(told).toEqual([]);
      await expect.poll(() => told).toEqual(['timeout']);
      await deadlineIn(ann, 60);
      await deadlineIn(ann, null);
      await sleep(120);
      expect(told).toEqual(['timeout']);
    });

    it('is not put off or repeated by other changes of the room', async () => {
      await start({ stuck: true }); // the game leaves the same deadline after the timeout
      const { ann } = await playing();
      await deadlineIn(ann, 100);
      for (let i = 0; i < 8; i++) {
        await ann.socket.emitWithAck('game:action', { type: 'touch' });
        await sleep(20);
      }
      expect(told).toEqual(['timeout']);
      await ann.socket.emitWithAck('game:action', { type: 'touch' });
      await sleep(50);
      expect(told).toEqual(['timeout']);
    });

    it('goes away with the room', async () => {
      await start();
      const ann = await enter('Ann');
      await ann.socket.emitWithAck('game:start');
      await deadlineIn(ann, 60);
      ann.socket.emit('room:leave');
      await expect.poll(() => server.rooms()).toBe(0);
      await sleep(100);
      expect(told).toEqual([]);
    });
  });

  describe('connections', () => {
    it('tells the game who went offline, came back and left', async () => {
      await start();
      const { bob, carl } = await playing();
      bob.socket.disconnect();
      await expect.poll(() => told).toEqual(['playerOffline: Bob offline']);
      expect((await plug().emitWithAck('room:resume', bob.session)).ok).toBe(true);
      carl.socket.emit('room:leave');
      await expect.poll(() => told).toEqual(['playerOffline: Bob offline', 'playerReturned: Bob here', 'playerLeft: ? gone']);
    });

    it('a second tab is not a return: the player was here all along', async () => {
      await start();
      const { bob } = await playing();
      expect((await plug().emitWithAck('room:resume', bob.session)).ok).toBe(true);
      await sleep(30);
      expect(told).toEqual([]);
    });
  });

  describe('the place of an offline player', () => {
    it('is free after the grace period, if the game does not keep it', async () => {
      await start();
      const { ann, bob } = await playing();
      bob.socket.disconnect();
      await expect.poll(() => ann.names).toEqual(['Ann', 'Carl']);
    });

    it('stays while the game is played, and they can come back; it is free once the game is over', async () => {
      await start({ keepsPlaces: true });
      const { ann, bob, carl } = await playing();
      bob.socket.disconnect();
      carl.socket.disconnect();
      await sleep(GRACE_MS * 2);
      expect(ann.names).toEqual(['Ann', 'Bob', 'Carl']);
      expect((await plug().emitWithAck('room:resume', bob.session)).ok).toBe(true);
      await ann.socket.emitWithAck('game:action', { type: 'finish' });
      await expect.poll(() => ann.names).toEqual(['Ann', 'Bob']); // Bob is back, Carl is still away
    });

    it('is not kept in the lobby', async () => {
      await start({ keepsPlaces: true });
      const ann = await enter('Ann');
      const bob = await enter('Bob', ann.session.code);
      bob.socket.disconnect();
      await expect.poll(() => ann.names).toEqual(['Ann']);
    });

    it('waits for the last one: a short loss of connection does not take the places of the others', async () => {
      await start({ keepsPlaces: true });
      const { ann, bob, carl } = await playing();
      bob.socket.disconnect();
      carl.socket.disconnect();
      await sleep(GRACE_MS * 2);
      ann.socket.disconnect();
      await sleep(GRACE_MS / 4);
      const back = await plug().emitWithAck('room:resume', ann.session);
      expect(back.room.players.map((p: { name: string }) => p.name)).toEqual(['Ann', 'Bob', 'Carl']);
    });

    it('does not keep a room where nobody is left', async () => {
      await start({ keepsPlaces: true });
      const { ann, bob, carl } = await playing();
      for (const phone of [bob, carl]) phone.socket.disconnect();
      await sleep(GRACE_MS * 2);
      expect(server.rooms()).toBe(1);
      ann.socket.disconnect();
      await expect.poll(() => server.rooms()).toBe(0);
    });

    it('closes the room at once when the last one here leaves', async () => {
      await start({ keepsPlaces: true });
      const { ann, bob, carl } = await playing();
      for (const phone of [bob, carl]) phone.socket.disconnect();
      await sleep(GRACE_MS * 2);
      ann.socket.emit('room:leave');
      await expect.poll(() => server.rooms()).toBe(0);
    });
  });

  describe('several games', () => {
    it('a room is found by its code alone, and says which game it plays', async () => {
      await start();
      const ann = await enter('Ann', undefined, 'other');
      // Bob came by a link of another game (or none): he is in Ann's room all the same.
      for (const [name, game] of [['Bob', 'clock'], ['Carl', undefined]]) {
        const joined = await plug().emitWithAck('room:join', { name, code: ann.session.code, game });
        expect(joined.room).toMatchObject({ code: ann.session.code, game: { id: 'other', from: 'other' } });
      }
      const clock = await enter('Dan');
      expect(clock.session.code).not.toBe(ann.session.code);
      expect(server.rooms()).toBe(2);
    });

    it.each(['chess', '', undefined, null, 7, '__proto__', { id: 'clock' }])('refuses a room for the game %j', async (game) => {
      await start();
      expect(await plug().emitWithAck('room:create', { name: 'Ann', game })).toEqual({ ok: false, error: 'UNKNOWN_GAME' });
      expect(server.rooms()).toBe(0);
    });
  });

  it('a quiet move changes the room, but no phone is told', async () => {
    await start();
    const { ann, bob, carl } = await playing();
    for (const { socket } of [ann, bob, carl]) await socket.emitWithAck('clock:sync'); // the start is behind
    const news: string[] = [];
    for (const { socket } of [ann, bob, carl]) socket.on('room:state', () => news.push('state'));
    expect(await bob.socket.emitWithAck('game:action', { type: 'quietDeadlineIn', ms: 120 })).toEqual({ ok: true });
    for (const { socket } of [ann, bob, carl]) await socket.emitWithAck('clock:sync');
    expect(news).toEqual([]);
    // It has counted all the same: the new deadline works, and that everybody hears of.
    await expect.poll(() => told).toEqual(['timeout']);
    await expect.poll(() => news).toHaveLength(3);
  });

  it('refuses what is not a move, and goes on', async () => {
    await start();
    const { ann, bob } = await playing();
    const junk = [null, undefined, 0, 'touch', [], ['touch'], {}, { type: null }, { type: 'castle' }, { type: ['touch'] }, { type: '__proto__' }, { type: 'constructor' }];
    for (const action of junk) {
      expect(await bob.socket.emitWithAck('game:action', action)).toEqual({ ok: false, error: 'INVALID_ACTION' });
    }
    // Without the function to answer, or without anything at all: nothing happens.
    bob.socket.emit('game:action');
    bob.socket.emit('game:action', { type: 'finish' });
    expect(await ann.socket.emitWithAck('game:action', { type: 'touch' })).toEqual({ ok: true });
    expect(server.roundsInProgress()).toBe(1);
    expect(await plug().emitWithAck('game:action', { type: 'touch' })).toEqual({ ok: false, error: 'NOT_IN_ROOM' });
  });
});
