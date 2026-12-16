import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import { SPY_NAMESPACE } from '@party/shared';
import { createApp } from './app.js';
import { openDatabase } from './db/database.js';
import { createInternalServer } from './internal.js';
import { testCatalog } from './spy/catalog.fixture.js';

describe('internal server', () => {
  let app: ReturnType<typeof createApp>;
  let internal: ReturnType<typeof createInternalServer>;
  let baseUrl = '';
  let internalUrl = '';
  const clients: Socket[] = [];

  const listen = async (server: { listen: (port: number, cb: () => void) => unknown; address: () => unknown }) => {
    await new Promise<void>((resolve) => server.listen(0, resolve));
    return `http://localhost:${(server.address() as AddressInfo).port}`;
  };
  const status = async () => (await fetch(`${internalUrl}/status`)).json();
  const player = () => {
    const client = connect(`${baseUrl}${SPY_NAMESPACE}`, { transports: ['websocket'] });
    clients.push(client);
    return client;
  };

  beforeEach(async () => {
    app = createApp({ db: openDatabase(':memory:'), spyCatalog: testCatalog });
    baseUrl = await listen(app.httpServer);
    internal = createInternalServer(app.spy);
    internalUrl = await listen(internal);
  });

  afterEach(async () => {
    for (const c of clients.splice(0)) c.disconnect();
    internal.close();
    await app.io.close();
  });

  it('GET /status: an idle server', async () => {
    expect(await status()).toEqual({ rooms: 0, roundsInProgress: 0, playersOnline: 0 });
  });

  it('GET /status counts rooms, rounds being played and connected players', async () => {
    const host = player();
    const created = await host.emitWithAck('room:create', { name: 'Аня' });
    if (!created.ok) throw new Error(created.error);
    const code = created.room.code;
    for (const name of ['Борис', 'Вера']) await player().emitWithAck('room:join', { code, name });
    await player().emitWithAck('room:create', { name: 'Гриша' }); // a second room, still in the lobby
    expect(await status()).toEqual({ rooms: 2, roundsInProgress: 0, playersOnline: 4 });

    const started = await host.emitWithAck('game:start');
    expect(started.ok).toBe(true);
    expect(await status()).toEqual({ rooms: 2, roundsInProgress: 1, playersOnline: 4 });

    // A lost connection keeps the place (5 min), but the player is not online.
    clients[1]!.disconnect();
    await expect.poll(status).toEqual({ rooms: 2, roundsInProgress: 1, playersOnline: 3 });
  });

  it('answers 404 for anything else', async () => {
    expect((await fetch(`${internalUrl}/health`)).status).toBe(404);
  });
});
