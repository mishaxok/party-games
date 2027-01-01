// Photos all the way: a made-up game that waits for one, the phones over Socket.IO, the photos over HTTP.
import { createServer, request, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DRAWINGS_API, PHOTO_LIMITS, PHOTOS_API, photoAuthorization, type SavedSession } from '@party/shared';
import { Server } from 'socket.io';
import { io as connect, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { createCompanyStore } from '../companies/store.js';
import type { GameDefinition } from '../core/game.js';
import type { GameSlot } from '../core/rooms.js';
import { registerRooms } from '../core/socket.js';
import { openDatabase } from '../db/database.js';
import type { BlockKind } from '../metrics.js';
import { createRateLimiter } from '../packs/rateLimit.js';
import { createPhotosApi } from './http.js';
import { frame, jpeg, part, photoOf, scan } from './jpeg.fixture.js';
import { createPhotoStore, type PhotoStore } from './store.js';

type Slot = GameSlot<object, object, { photos: Record<string, string>; over: boolean }>;
/** `show`: the results, still with the photos. */
type Move = { type: 'show' } | { type: 'finish' };

/** Everybody may take a photo of themselves while it is played, and take it anew. */
const photoGame = {
  info: { id: 'photo', path: '/photo', minPlayers: 1, maxPlayers: 5 },
  newSlot: () => ({ settings: {}, memory: {}, state: null }),
  restoreSlot: () => ({ settings: {}, memory: {}, state: null }),
  changeSettings: (slot) => ({ ok: true, slot }),
  catalog: () => ({}),
  canStart: () => ({ ok: true }),
  start: (slot) => ({ ...slot, state: { photos: {}, over: false } }),
  parseMove: ({ type }) => (type === 'show' || type === 'finish' ? { type } : null),
  reduce(slot, action) {
    if (action.type !== 'player') return { ok: true, slot };
    return { ok: true, slot: { ...slot, state: action.move.type === 'show' && slot.state ? { ...slot.state, over: true } : null } };
  },
  photos: {
    take: (slot, playerId, id) =>
      slot.state && !slot.state.over
        ? { ok: true, slot: { ...slot, state: { ...slot.state, photos: { ...slot.state.photos, [playerId]: id } } } }
        : { ok: false, error: 'WRONG_PHASE' },
    needed: ({ state }) => Object.values(state?.photos ?? {}),
  },
  drawing: ({ state }, id, playerId) => (state?.over && (id === 'dot' || id === `of-${playerId}`) ? [[0, 0, 'AAAA']] : null),
  deadline: () => null,
  phase: ({ over }) => (over ? 'results' : 'playing'),
  lobbyView: () => ({}),
  view: ({ state }) => ({ photos: state?.photos }),
  keepsPlaces: () => false,
} satisfies GameDefinition<Slot, Move, 'WRONG_PHASE', object, object, object>;

const { photos: _, drawing: __, ...rest } = photoGame;
const plainGame = { ...rest, info: { ...photoGame.info, id: 'plain', path: '/plain' } };

interface Phone {
  socket: Socket;
  session: SavedSession;
}

describe('/api/photos', () => {
  let io: Server;
  let http: HttpServer;
  let store: PhotoStore;
  let blocked: BlockKind[];
  const clients: Socket[] = [];

  async function start({ space, uploads = 100 }: { space?: { room: number; server: number }; uploads?: number } = {}) {
    store = createPhotoStore(space);
    blocked = [];
    http = createServer((req, res) => void api.handle(req, res).then((handled) => handled || res.writeHead(404).end('not ours')));
    io = new Server(http);
    const rooms = registerRooms(io, [photoGame, plainGame], 'photo', createCompanyStore(openDatabase(':memory:')), { photos: store });
    const api = createPhotosApi(rooms, {
      uploads: createRateLimiter({ limit: uploads, windowMs: 60_000 }),
      report: (kind) => void blocked.push(kind),
    });
    await new Promise<void>((resolve) => http.listen(0, resolve));
  }

  afterEach(async () => {
    clients.splice(0).forEach((client) => client.disconnect());
    await io.close();
  });

  const origin = () => `http://localhost:${(http.address() as AddressInfo).port}`;

  async function enter(name: string, code?: string, game = 'photo'): Promise<Phone> {
    const socket = connect(`${origin()}/rooms`, { transports: ['websocket'], forceNew: true });
    clients.push(socket);
    const entered = await socket.emitWithAck(code ? 'room:join' : 'room:create', { name, code, game });
    if (!entered.ok) throw new Error(entered.error);
    return { socket, session: { code: entered.room.code, playerId: entered.playerId, sessionToken: entered.sessionToken } };
  }

  async function playing() {
    const ann = await enter('Ann');
    const bob = await enter('Bob', ann.session.code);
    expect(await ann.socket.emitWithAck('game:start')).toEqual({ ok: true });
    return { ann, bob };
  }

  const send = (session: SavedSession | null, body: Buffer | string = photoOf(), headers: Record<string, string> = {}) =>
    fetch(origin() + PHOTOS_API, {
      method: 'POST',
      body: new Uint8Array(Buffer.from(body)),
      headers: { 'Content-Type': 'image/jpeg', ...(session && { Authorization: photoAuthorization(session) }), ...headers },
    });
  const look = (session: SavedSession | null, id: string) =>
    fetch(`${origin()}${PHOTOS_API}/${id}`, { headers: session ? { Authorization: photoAuthorization(session) } : {} });
  const answerOf = async (response: Response) => [response.status, ((await response.json()) as { error?: string }).error];

  async function sent(session: SavedSession, body?: Buffer): Promise<string> {
    const response = await send(session, body);
    expect(response.status).toBe(201);
    return ((await response.json()) as { id: string }).id;
  }

  it('shows a photo to the players of the room, and nobody may keep it', async () => {
    await start();
    const { ann, bob } = await playing();
    let told = '';
    bob.socket.on('room:state', (room) => (told = JSON.stringify(room)));
    const id = await sent(ann.session);
    await expect.poll(() => told).toContain(id);
    for (const { session } of [ann, bob]) {
      const photo = await look(session, id);
      expect(photo.status).toBe(200);
      expect(photo.headers.get('content-type')).toBe('image/jpeg');
      expect(photo.headers.get('cache-control')).toBe('no-store');
      expect(Buffer.from(await photo.arrayBuffer())).toEqual(photoOf());
    }
  });

  it('keeps no metadata', async () => {
    await start();
    const { ann } = await playing();
    const id = await sent(ann.session, jpeg(part(0xe1, 'Exif\0\0 GPS'), frame(300, 200), scan()));
    expect(Buffer.from(await (await look(ann.session, id)).arrayBuffer())).toEqual(jpeg(frame(300, 200), scan()));
  });

  it('lets nobody else in: no key, a wrong one, another room, a player who has left', async () => {
    await start();
    const { ann, bob } = await playing();
    const stranger = (await playing()).ann;
    const id = await sent(ann.session);
    const wrong = [
      null,
      { ...ann.session, sessionToken: 'wrong' },
      { ...ann.session, sessionToken: bob.session.sessionToken },
      { ...stranger.session, code: ann.session.code },
      { ...ann.session, code: 'ZZZZ' },
    ];
    for (const session of wrong) {
      expect(await answerOf(await look(session, id))).toEqual([401, 'UNAUTHORIZED']);
      expect(await answerOf(await send(session))).toEqual([401, 'UNAUTHORIZED']);
    }
    // In a room of their own they are at home, but the photo is not there.
    expect(await answerOf(await look(stranger.session, id))).toEqual([404, 'NOT_FOUND']);
    bob.socket.emit('room:leave');
    await expect.poll(async () => (await look(bob.session, id)).status).toBe(401);
    expect(store.size()).toBe(photoOf().length);
  });

  it('takes only photos', async () => {
    await start();
    const { ann } = await playing();
    expect(await answerOf(await send(ann.session, '<script>alert(1)</script>'))).toEqual([400, 'NOT_A_PHOTO']);
    expect(await answerOf(await send(ann.session, photoOf(100, 721)))).toEqual([400, 'NOT_A_PHOTO']);
    expect(await answerOf(await send(ann.session, photoOf(), { 'Content-Type': 'text/html' }))).toEqual([415, 'BAD_REQUEST']);
    expect(store.size()).toBe(0);
  });

  it('takes a photo of 300 KB and not a byte more, said beforehand or not', async () => {
    await start();
    const { ann } = await playing();
    const spare = PHOTO_LIMITS.bytes - photoOf(0).length;
    await sent(ann.session, photoOf(spare));
    expect(await answerOf(await send(ann.session, photoOf(spare + 1)))).toEqual([413, 'TOO_LARGE']);
    // In pieces, without a Content-Length.
    const status = await new Promise((resolve, reject) => {
      const req = request(origin() + PHOTOS_API, {
        method: 'POST',
        headers: { 'Content-Type': 'image/jpeg', Authorization: photoAuthorization(ann.session) },
      });
      req.on('response', (res) => resolve(res.statusCode));
      req.on('error', reject);
      req.write(photoOf(spare));
      req.write(Buffer.alloc(10));
    });
    expect(status).toBe(413);
  });

  it('refuses a photo the game does not wait for, and forgets it', async () => {
    await start();
    const ann = await enter('Ann');
    expect(await answerOf(await send(ann.session))).toEqual([409, 'NOT_NOW']);
    const plain = await enter('Bob', undefined, 'plain');
    await plain.socket.emitWithAck('game:start');
    expect(await answerOf(await send(plain.session))).toEqual([409, 'NOT_NOW']);
    expect(store.size()).toBe(0);
  });

  it('says when there is no room left, and the photos it has stay', async () => {
    const size = photoOf().length;
    await start({ space: { room: 2 * size, server: 3 * size } });
    const { ann, bob } = await playing();
    const other = await playing();
    const id = await sent(ann.session);
    await sent(bob.session);
    expect(await answerOf(await send(ann.session))).toEqual([507, 'NO_ROOM_LEFT']);
    expect((await look(bob.session, id)).status).toBe(200);
    await sent(other.ann.session);
    expect(await answerOf(await send(other.bob.session))).toEqual([507, 'NO_ROOM_LEFT']);
  });

  it('deletes a photo that was taken anew', async () => {
    await start();
    const { ann, bob } = await playing();
    const [first, second] = [await sent(ann.session), await sent(ann.session)];
    expect((await look(bob.session, first)).status).toBe(404);
    expect((await look(bob.session, second)).status).toBe(200);
  });

  it('deletes the photos when the game is over, another one is chosen or everybody has left', async () => {
    await start();
    const { ann, bob } = await playing();
    await sent(ann.session);
    await ann.socket.emitWithAck('game:action', { type: 'finish' });
    expect(store.size()).toBe(0);

    await ann.socket.emitWithAck('game:start');
    await sent(ann.session);
    await ann.socket.emitWithAck('game:action', { type: 'show' });
    expect(store.size()).toBeGreaterThan(0);
    expect(await ann.socket.emitWithAck('room:setGame', { game: 'plain' })).toEqual({ ok: true });
    expect(store.size()).toBe(0);

    expect(await ann.socket.emitWithAck('room:setGame', { game: 'photo' })).toEqual({ ok: true });
    await ann.socket.emitWithAck('game:start');
    await sent(ann.session);
    expect(store.size()).toBeGreaterThan(0);
    ann.socket.emit('room:leave');
    bob.socket.emit('room:leave');
    await expect.poll(() => store.size()).toBe(0);
  });

  it('does not take photos from one player without end', async () => {
    await start({ uploads: 2 });
    const { ann, bob } = await playing();
    await sent(ann.session);
    await sent(ann.session);
    const refused = await send(ann.session);
    expect(refused.headers.get('retry-after')).toBe('60');
    expect(await answerOf(refused)).toEqual([429, 'RATE_LIMITED']);
    expect(blocked).toEqual(['photos']);
    await sent(bob.session);
  });

  it('shows a drawing to the players of the room, when the game allows it', async () => {
    await start();
    const { ann, bob } = await playing();
    const stranger = await enter('Eve');
    const see = (session: SavedSession | null, id = 'dot', method = 'GET') =>
      fetch(`${origin()}${DRAWINGS_API}/${id}`, { method, headers: session ? { Authorization: photoAuthorization(session) } : {} });
    expect(await answerOf(await see(bob.session))).toEqual([404, 'NOT_FOUND']);
    await ann.socket.emitWithAck('game:action', { type: 'show' });
    const response = await see(bob.session);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('content-type')).toBe('application/json');
    expect(await response.json()).toEqual([[0, 0, 'AAAA']]);
    expect(await answerOf(await see(bob.session, 'other'))).toEqual([404, 'NOT_FOUND']);
    // The game knows who asks.
    const own = `of-${bob.session.playerId}`;
    expect([(await see(bob.session, own)).status, (await see(ann.session, own)).status]).toEqual([200, 404]);
    expect(await answerOf(await see(bob.session, 'dot', 'POST'))).toEqual([405, 'BAD_REQUEST']);
    for (const session of [null, { ...bob.session, sessionToken: 'wrong' }, { ...stranger.session, code: ann.session.code }]) {
      expect(await answerOf(await see(session))).toEqual([401, 'UNAUTHORIZED']);
    }
    // Their own room is another one, and a game without drawings has none.
    expect(await answerOf(await see(stranger.session))).toEqual([404, 'NOT_FOUND']);
    const plain = await enter('Kim', undefined, 'plain');
    expect(await answerOf(await see(plain.session))).toEqual([404, 'NOT_FOUND']);
  });

  it('answers only its own addresses and methods', async () => {
    await start();
    const { ann } = await playing();
    const headers = { Authorization: photoAuthorization(ann.session) };
    expect((await fetch(origin() + PHOTOS_API, { headers })).status).toBe(405);
    expect((await fetch(`${origin()}${PHOTOS_API}/x`, { method: 'DELETE', headers })).status).toBe(405);
    expect(await (await fetch(`${origin()}/api/photosets`)).text()).toBe('not ours');
  });
});
