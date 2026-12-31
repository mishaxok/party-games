// The way of a pack of questions through the real server: the API, the room, a company that opens again.
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import { ROOMS_NAMESPACE, whoStatsPath, type WhoCompanyStatsResponse, type WhoRoomView } from '@party/shared';
import { createApp } from '../../app.js';
import { createCompanyStore } from '../../companies/store.js';
import { openDatabase, type Database } from '../../db/database.js';
import { createLogger } from '../../logger.js';
import { testCatalog } from '../spy/catalog.fixture.js';
import { contents } from './table.fixture.js';

let app: ReturnType<typeof createApp>;
let url: string;
let logs: string;
let phones: Socket[];
let db: Database;

beforeEach(async () => {
  [logs, phones] = ['', []];
  const log = createLogger({ level: 'debug', destination: { write: (line: string) => void (logs += line) } });
  const database = (db = openDatabase(':memory:'));
  app = createApp({ db: database, companies: createCompanyStore(database), spyCatalog: testCatalog, whoContents: contents, log });
  await new Promise<void>((resolve) => app.httpServer.listen(0, resolve));
  url = `http://localhost:${(app.httpServer.address() as AddressInfo).port}`;
});
afterEach(async () => {
  phones.forEach((phone) => phone.disconnect());
  await app.io.close();
});

async function enter(name: string, code?: string) {
  const socket = connect(url + ROOMS_NAMESPACE, { transports: ['websocket'], forceNew: true });
  phones.push(socket);
  const phone = { socket, traffic: '', room: undefined as unknown as WhoRoomView };
  socket.onAny((...event) => (phone.traffic += JSON.stringify(event)));
  socket.on('room:state', (room: WhoRoomView) => (phone.room = room));
  const entered = await socket.emitWithAck(code ? 'room:join' : 'room:create', { name, code, game: 'who' });
  expect(entered.ok).toBe(true);
  phone.room ??= entered.room;
  return phone;
}

const questions = (mark: string) => ({ type: 'questions', title: 'Наши', items: Array.from({ length: 30 }, (_, i) => ({ text: `Кто ${mark}${i}?` })) });

async function api(method: string, path: string, body?: unknown, token?: string) {
  const headers = { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) };
  const response = await fetch(`${url}/api/packs${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return (await response.json()) as { pack: { id: string }; ownerToken: string };
}

it('the host brings a pack in; the others see its name, and no log has a question', async () => {
  const { pack, ownerToken } = await api('POST', '', questions('вопросик'));
  const ann = await enter('Ann');
  const { code } = ann.room;
  const others = [await enter('Bob', code), await enter('Carl', code)];

  const add = { packId: pack.id, ownerToken };
  expect(await others[0]!.socket.emitWithAck('room:addPack', add)).toEqual({ ok: false, error: 'NOT_HOST' });
  expect(await ann.socket.emitWithAck('room:addPack', { ...add, ownerToken: 's'.repeat(43) })).toEqual({ ok: false, error: 'PACK_NOT_FOUND' });
  expect(await ann.socket.emitWithAck('room:addPack', add)).toEqual({ ok: true });
  await expect.poll(() => others.map(({ room }) => room?.game.ownPacks)).toEqual([0, 1].map(() => [{ id: pack.id, title: 'Наши', questions: 30 }]));

  expect(await ann.socket.emitWithAck('game:start')).toEqual({ ok: true });
  await expect.poll(() => others[0]!.room.phase).toBe('playing');
  expect(others[0]!.traffic).not.toContain('вопросик');
  expect(logs).not.toBe('');
  expect(logs).not.toContain('вопросик');
  expect(logs).not.toContain('Наши');
});

it("a company's room opens again with its owner's pack as it is now", async () => {
  const { pack, ownerToken } = await api('POST', '', questions('старый'));
  const ann = await enter('Ann');
  const { code } = ann.room;
  expect((await ann.socket.emitWithAck('room:pin', { name: 'Дача', ownerToken })).ok).toBe(true);
  expect(await ann.socket.emitWithAck('room:addPack', { packId: pack.id, ownerToken })).toEqual({ ok: true });
  ann.socket.emit('room:leave');
  expect((await ann.socket.emitWithAck('game:start')).ok).toBe(false); // she has left: the room is closed
  await api('PUT', `/${pack.id}`, { ...questions('новый'), title: 'Свежие' }, ownerToken);

  const bob = await enter('Bob', code);
  expect(bob.room.game.settings.packIds).toEqual([pack.id]);
  expect(bob.room.game.ownPacks).toEqual([{ id: pack.id, title: 'Свежие', questions: 30 }]);
});

it('a company: what it has played is saved, and what it has seen comes back with the room', async () => {
  const { pack, ownerToken } = await api('POST', '', questions('вопросик'));
  const ann = await enter('Анна');
  const { code } = ann.room;
  const others = [await enter('Борис', code), await enter('Вера', code)];
  const everybody = [ann, ...others];
  expect((await ann.socket.emitWithAck('room:addPack', { packId: pack.id, ownerToken })).ok).toBe(true);
  expect((await ann.socket.emitWithAck('room:pin', { name: 'Дача', ownerToken })).ok).toBe(true);
  const plain = { jokes: false, whose: false, heroTruth: false, facts: false, remix: false, context: false };
  expect((await ann.socket.emitWithAck('room:updateSettings', plain)).ok).toBe(true);
  expect(await ann.socket.emitWithAck('game:start')).toEqual({ ok: true });
  await expect.poll(() => ann.room.phase).toBe('playing');

  // To the first reveal; then one goes, and the trip is over with it.
  const stepOf = () => ann.room.game.trip!.step;
  const intro = stepOf().id;
  await ann.socket.emitWithAck('game:action', { type: 'next', step: intro });
  await expect.poll(() => stepOf().kind).toBe('choice');
  const { id: step } = stepOf();
  const voteFor = ann.room.players[0]!.id;
  for (const { socket } of everybody) await socket.emitWithAck('game:action', { type: 'answer', step, answer: voteFor });
  await expect.poll(() => stepOf().kind).toBe('reveal');
  others[1]!.socket.emit('room:leave');
  await expect.poll(() => ann.room.phase).toBe('results');

  const body = (await (await fetch(url + whoStatsPath(code))).json()) as WhoCompanyStatsResponse;
  expect(body.stats).toEqual({ trips: 1, players: ['Анна', 'Борис'].map((name) => ({ name, trips: 1, titles: [] })), knowing: [] });

  const store = createCompanyStore(db);
  const kept = store.memoryOf(code, 'who') as { seenCards: string[]; seenStops: string[] };
  expect(kept.seenCards).toEqual([expect.stringContaining(`${pack.id}/`)]);
  expect(kept.seenStops).toHaveLength(1);

  // Everybody goes, the room closes; the next evening it still knows what it has seen.
  for (const { socket } of [ann, others[0]!]) socket.emit('room:leave');
  expect((await ann.socket.emitWithAck('game:start')).ok).toBe(false);
  await expect.poll(() => logs).toContain('room closed');
  await enter('Анна', code);
  expect(store.memoryOf(code, 'who')).toEqual(kept);

  // The pack is the only place where its questions are; the logs have no names either.
  const saved = ['company_games', 'who_trips', 'who_trip_players', 'who_guesses', 'company_players'].map((table) => JSON.stringify(db.prepare(`SELECT * FROM ${table}`).all())).join();
  expect(saved).not.toContain('вопросик');
  for (const name of ['вопросик', 'Анна', 'Борис', 'Вера', 'Дача']) expect(logs).not.toContain(name);
  expect(logs).toContain('trip saved');
});
