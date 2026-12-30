// The way of a pack of questions through the real server: the API, the room, a company that opens again.
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import { ROOMS_NAMESPACE, type WhoRoomView } from '@party/shared';
import { createApp } from '../../app.js';
import { createCompanyStore } from '../../companies/store.js';
import { openDatabase } from '../../db/database.js';
import { createLogger } from '../../logger.js';
import { testCatalog } from '../spy/catalog.fixture.js';
import { content } from './table.fixture.js';

let app: ReturnType<typeof createApp>;
let url: string;
let logs: string;
let phones: Socket[];

beforeEach(async () => {
  [logs, phones] = ['', []];
  const log = createLogger({ level: 'debug', destination: { write: (line: string) => void (logs += line) } });
  const database = openDatabase(':memory:');
  app = createApp({ db: database, companies: createCompanyStore(database), spyCatalog: testCatalog, whoContent: content, log });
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
