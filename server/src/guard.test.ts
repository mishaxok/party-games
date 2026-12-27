import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { openDatabase } from './db/database.js';
import { addressOf, createGuard, type Limits } from './guard.js';
import { createLogger } from './logger.js';
import { createMetrics } from './metrics.js';
import { testCatalog } from './games/spy/catalog.fixture.js';

describe('addressOf', () => {
  it("takes Cloudflare's header if it is an address, otherwise the socket's", () => {
    expect(addressOf({ 'cf-connecting-ip': '1.2.3.4' }, '172.18.0.5')).toBe('1.2.3.4');
    expect(addressOf({}, '172.18.0.5')).toBe('172.18.0.5');
    expect(addressOf({}, '::ffff:172.18.0.5')).toBe('172.18.0.5');
    expect(addressOf({ 'cf-connecting-ip': 'anything else' }, '172.18.0.5')).toBe('172.18.0.5');
    expect(addressOf({}, undefined)).toBe('unknown');
  });

  it('counts an IPv6 network as one address', () => {
    const of = (ip: string) => addressOf({ 'cf-connecting-ip': ip }, undefined);
    expect(of('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:1:2::/64');
    expect(of('2001:0DB8:0001:0002::1')).toBe('2001:db8:1:2::/64');
    expect(of('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(of('2001:db8:1:3::1')).not.toBe(of('2001:db8:1:2::1'));
  });
});

it('refusals are all counted, but logged once a minute and without the address', () => {
  const lines: string[] = [];
  let time = 0;
  const metrics = createMetrics();
  const log = createLogger({ destination: { write: (line: string) => void lines.push(line) } });
  const guard = createGuard({ log, metrics, limits: { newRooms: 1 }, now: () => time });
  expect(guard.mayCreateRoom('1.2.3.4')).toBe(true);
  for (let i = 0; i < 5; i++) expect(guard.mayCreateRoom('1.2.3.4')).toBe(false);
  expect(guard.mayCreateRoom('5.6.7.8')).toBe(true);
  expect(lines).toHaveLength(1);
  expect(lines[0]).not.toContain('1.2.3.4');
  expect(metrics.render({ rooms: 0, playersOnline: 0, roundsInProgress: 0 })).toContain('party_blocked_total{kind="new_rooms"} 5');
  time = 10 * 60_000;
  expect(guard.mayCreateRoom('1.2.3.4')).toBe(true);
});

describe('the server under abuse', () => {
  let app: ReturnType<typeof createApp> | undefined;
  let url = '';
  const sockets: Socket[] = [];

  async function start(limits: Partial<Limits>) {
    app = createApp({ db: openDatabase(':memory:'), spyCatalog: testCatalog, limits });
    await new Promise<void>((resolve) => app!.httpServer.listen(0, resolve));
    url = `http://localhost:${(app.httpServer.address() as AddressInfo).port}`;
  }
  /** A phone behind this address; null if the server did not let it in. */
  async function phone(address = '1.1.1.1'): Promise<Socket | null> {
    const socket = io(`${url}/rooms`, { forceNew: true, reconnection: false, extraHeaders: { 'cf-connecting-ip': address } });
    sockets.push(socket);
    return new Promise((resolve) => {
      socket.on('connect', () => resolve(socket));
      socket.on('connect_error', () => resolve(null));
    });
  }
  const get = (path: string, address = '1.1.1.1') => fetch(url + path, { headers: { 'cf-connecting-ip': address } });

  afterEach(async () => {
    for (const socket of sockets.splice(0)) socket.close();
    await app?.io.close();
  });

  it('wrong codes: joining, resuming and the statistics share one limit; then right codes are refused too', async () => {
    await start({ wrongCodes: 3 });
    const host = (await phone('9.9.9.9'))!;
    const { room } = await host.emitWithAck('room:create', { name: 'Host', game: 'spy' });
    const wrong = room.code === 'AAAA' ? 'BBBB' : 'AAAA';
    const guest = (await phone())!;

    expect((await guest.emitWithAck('room:join', { name: 'G', code: wrong })).error).toBe('ROOM_NOT_FOUND');
    // An existing room with a made-up session is a guess as well.
    expect((await guest.emitWithAck('room:resume', { code: room.code, playerId: 'x', sessionToken: 'x' })).error).toBe('SESSION_NOT_FOUND');
    expect((await get(`/api/companies/${wrong}/stats`)).status).toBe(404);

    expect((await guest.emitWithAck('room:join', { name: 'G', code: room.code })).error).toBe('TOO_MANY_TRIES');
    expect((await guest.emitWithAck('room:resume', { code: room.code, playerId: 'x', sessionToken: 'x' })).error).toBe('TOO_MANY_TRIES');
    expect((await get(`/api/companies/${wrong}/stats`)).status).toBe(429);

    // Everybody else plays on.
    const friend = (await phone('2.2.2.2'))!;
    expect((await friend.emitWithAck('room:join', { name: 'F', code: room.code })).ok).toBe(true);
  });

  it('a player who is really in the room comes back even when their address is blocked', async () => {
    await start({ wrongCodes: 1 });
    const player = (await phone())!;
    const { room, playerId, sessionToken } = await player.emitWithAck('room:create', { name: 'Host', game: 'spy' });
    const other = (await phone())!;
    await other.emitWithAck('room:join', { name: 'G', code: room.code === 'AAAA' ? 'BBBB' : 'AAAA' });
    const back = (await phone())!;
    expect((await back.emitWithAck('room:resume', { code: room.code, playerId, sessionToken })).ok).toBe(true);
  });

  it('new rooms: a limit per address and one for the whole server', async () => {
    await start({ newRooms: 2, rooms: 3 });
    const create = async (address: string) => (await phone(address))!.emitWithAck('room:create', { name: 'W', game: 'spy' });
    expect((await create('1.1.1.1')).ok).toBe(true);
    expect((await create('1.1.1.1')).ok).toBe(true);
    expect((await create('1.1.1.1')).error).toBe('TOO_MANY_TRIES');
    expect((await create('2.2.2.2')).ok).toBe(true);
    expect((await create('3.3.3.3')).error).toBe('SERVER_FULL');
  });

  it('companies: a limit per day', async () => {
    await start({ newCompanies: 1 });
    const pin = async () => {
      const host = (await phone())!;
      await host.emitWithAck('room:create', { name: 'W', game: 'spy' });
      return host.emitWithAck('room:pin', { name: 'Us' });
    };
    expect((await pin()).ok).toBe(true);
    expect((await pin()).error).toBe('TOO_MANY_TRIES');
  });

  it('connections: a limit per address, freed when a phone leaves', async () => {
    await start({ connections: 2 });
    const first = await phone();
    expect(first).not.toBeNull();
    expect(await phone()).not.toBeNull();
    expect(await phone()).toBeNull();
    expect(await phone('2.2.2.2')).not.toBeNull();
    first!.close();
    await expect.poll(async () => (await phone()) !== null).toBe(true);
  });

  it('a flood of messages: the phone is disconnected, the others are not', async () => {
    await start({ messages: 10 });
    const noisy = (await phone())!;
    const quiet = (await phone())!;
    const gone = new Promise((resolve) => noisy.on('disconnect', resolve));
    for (let i = 0; i < 50; i++) noisy.emit('clock:sync', () => {});
    expect(await gone).toBe('io server disconnect');
    expect(await quiet.emitWithAck('clock:sync')).toBeTypeOf('number');
  });

  it('a huge message closes the connection', async () => {
    await start({});
    const noisy = (await phone())!;
    const gone = new Promise((resolve) => noisy.on('disconnect', resolve));
    noisy.emit('room:join', { name: 'x'.repeat(100_000), code: 'AAAA' });
    await gone;
    expect((await get('/health')).status).toBe(200);
  });

  it('too many API requests get 429 with Retry-After; the site itself does not', async () => {
    await start({ apiRequests: 2 });
    expect((await get('/api/packs')).status).toBe(200);
    expect((await get('/api/packs')).status).toBe(200);
    const refused = await get('/api/packs');
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get('retry-after'))).toBeGreaterThan(0);
    expect((await get('/health')).status).toBe(200);
    expect((await get('/api/packs', '2.2.2.2')).status).toBe(200);
  });
});
