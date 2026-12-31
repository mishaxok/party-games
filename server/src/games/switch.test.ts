// "Spy" → "Кто из нас?" → "Spy" in one room, with the real games: the core alone is checked in core/socket.test.ts.
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import { ROOMS_NAMESPACE, type SpyRoomView, type WhoRoomView } from '@party/shared';
import { createApp } from '../app.js';
import { openDatabase } from '../db/database.js';
import { createLogger } from '../logger.js';
import { testCatalog } from './spy/catalog.fixture.js';
import { contents } from './who/table.fixture.js';

const NAMES = ['Ann', 'Bob', 'Carl'];
const LANGS = ['ru', 'uk', 'en'];
const [firstSet, ...otherSets] = testCatalog.sets;
const spyCatalog = { ...testCatalog, sets: [{ ...firstSet!, name: { ru: 'Альфа', uk: 'Альфа-укр', en: 'Alpha' } }, ...otherSets] };

describe('"Spy" and "Кто из нас?" in one room', () => {
  let app: ReturnType<typeof createApp>;
  let logs: string;
  let phones: Socket[];
  /** The last room and catalog of each phone, and everything it got. */
  let rooms: (SpyRoomView | WhoRoomView)[];
  let catalogs: any[];
  let traffic: string[];
  let ids: string[];

  beforeEach(async () => {
    [logs, phones, rooms, catalogs, traffic, ids] = ['', [], [], [], [], []];
    const log = createLogger({ level: 'debug', destination: { write: (line: string) => void (logs += line) } });
    app = createApp({ db: openDatabase(':memory:'), spyCatalog, whoContents: contents, log });
    await new Promise<void>((resolve) => app.httpServer.listen(0, resolve));
    const url = `http://localhost:${(app.httpServer.address() as AddressInfo).port}`;
    let code: string | undefined;
    for (const [i, name] of NAMES.entries()) {
      const phone = connect(url + ROOMS_NAMESPACE, { transports: ['websocket'], forceNew: true });
      phones.push(phone);
      traffic[i] = '';
      phone.onAny((...event) => (traffic[i] += JSON.stringify(event)));
      phone.on('room:state', (room) => (rooms[i] = room));
      phone.on('room:game', ({ room, catalog }) => ([rooms[i], catalogs[i]] = [room, catalog]));
      const entered = await phone.emitWithAck(code ? 'room:join' : 'room:create', { name, code, game: 'spy', lang: LANGS[i] });
      [code, ids[i], rooms[i], catalogs[i]] = [entered.room.code, entered.playerId, entered.room, entered.catalog];
    }
  });
  afterEach(async () => {
    phones.forEach((phone) => phone.disconnect());
    await app.io.close();
  });

  const host = (event: string, ...data: unknown[]) => phones[0]!.emitWithAck(event, ...data);
  const everybody = (game: string, phase: string) =>
    expect.poll(() => rooms.map((room) => `${room.game.id} ${room.phase}`)).toEqual(NAMES.map(() => `${game} ${phase}`));

  it('plays both and comes back to the settings it had', async () => {
    const { code } = rooms[0]!;
    const spyCatalogs = [...catalogs];
    expect(await host('room:updateSettings', { difficulty: 'hard' })).toEqual({ ok: true });
    expect(await host('game:start')).toEqual({ ok: true });
    await everybody('spy', 'playing');
    expect(await host('room:setGame', { game: 'who' })).toEqual({ ok: false, error: 'GAME_IN_PROGRESS' });
    const spy = rooms.findIndex((room) => JSON.stringify(room).includes('"isSpy":true'));
    expect(spy).toBeGreaterThanOrEqual(0);
    expect(await phones[spy]!.emitWithAck('game:action', { type: 'guess', guess: 'nowhere at all' })).toEqual({ ok: true });
    await everybody('spy', 'results');

    traffic.fill('');
    expect(await host('room:setGame', { game: 'who' })).toEqual({ ok: true });
    await everybody('who', 'lobby');
    for (const [i, room] of rooms.entries()) {
      expect(room.code).toBe(code);
      expect(room.players.map((p) => [p.id, p.isHost])).toEqual(ids.map((id, at) => [id, at === 0]));
      expect(new Set(Object.values((room as WhoRoomView).game.avatars)).size).toBe(NAMES.length);
      expect(catalogs[i]).toHaveProperty('themes');
      expect(traffic[i]).not.toMatch(/sessionToken|isSpy|spyName|"role"|locationSets/);
    }
    expect(await host('game:start')).toEqual({ ok: true });
    await everybody('who', 'playing');
    expect(await host('room:setGame', { game: 'spy' })).toEqual({ ok: false, error: 'GAME_IN_PROGRESS' });
    // The host alone can't go on.
    for (const i of [1, 2]) phones[i]!.emit('room:leave');
    await expect.poll(() => rooms[0]!.phase).not.toBe('playing');

    expect(await host('room:setGame', { game: 'spy' })).toEqual({ ok: true });
    await expect.poll(() => rooms[0]!.game.id).toBe('spy');
    expect(rooms[0]).toMatchObject({ code, phase: 'lobby', game: { settings: { difficulty: 'hard' } } });
    expect(catalogs[0]).toEqual(spyCatalogs[0]);
    expect(logs).toContain('game switched');
    for (const secret of [...NAMES, ...ids]) expect(logs).not.toContain(secret);
  });

  it('gives every phone the content in its own language, both ways', async () => {
    const before = [...catalogs];
    await host('room:setGame', { game: 'who' });
    await everybody('who', 'lobby');
    await host('room:setGame', { game: 'spy' });
    await everybody('spy', 'lobby');
    expect(catalogs).toEqual(before);
    expect(new Set(before.map((catalog) => JSON.stringify(catalog))).size).toBe(LANGS.length);
  });
});
