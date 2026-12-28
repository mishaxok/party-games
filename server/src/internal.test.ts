import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import { ROOMS_NAMESPACE } from '@party/shared';
import { createApp } from './app.js';
import { openDatabase } from './db/database.js';
import { createInternalServer } from './internal.js';
import { testCatalog } from './games/spy/catalog.fixture.js';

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
    const client = connect(`${baseUrl}${ROOMS_NAMESPACE}`, { transports: ['websocket'] });
    clients.push(client);
    return client;
  };

  beforeEach(async () => {
    app = createApp({ db: openDatabase(':memory:'), spyCatalog: testCatalog });
    baseUrl = await listen(app.httpServer);
    internal = createInternalServer(app.rooms, app.metrics);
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
    const created = await host.emitWithAck('room:create', { name: 'Аня', game: 'spy' });
    if (!created.ok) throw new Error(created.error);
    const code = created.room.code;
    for (const name of ['Борис', 'Вера']) await player().emitWithAck('room:join', { code, name });
    await player().emitWithAck('room:create', { name: 'Гриша', game: 'spy' }); // a second room, still in the lobby
    expect(await status()).toEqual({ rooms: 2, roundsInProgress: 0, playersOnline: 4 });

    const started = await host.emitWithAck('game:start');
    expect(started.ok).toBe(true);
    expect(await status()).toEqual({ rooms: 2, roundsInProgress: 1, playersOnline: 4 });

    // A lost connection keeps the place (5 min), but the player is not online.
    clients[1]!.disconnect();
    await expect.poll(status).toEqual({ rooms: 2, roundsInProgress: 1, playersOnline: 3 });
  });

  describe('GET /metrics', () => {
    const metrics = async () => {
      const res = await fetch(`${internalUrl}/metrics`);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('text/plain; version=0.0.4; charset=utf-8');
      return res.text();
    };

    /** Creates a room of three, plays one round and the host ends it (the spy wins). */
    async function playRound() {
      const host = player();
      const created = await host.emitWithAck('room:create', { name: 'Аня', game: 'spy' });
      if (!created.ok) throw new Error(created.error);
      const code = created.room.code;
      for (const name of ['Борис', 'Вера']) await player().emitWithAck('room:join', { code, name });
      expect(await host.emitWithAck('game:start')).toEqual({ ok: true });
      const playing = await metrics();
      expect(await host.emitWithAck('game:action', { type: 'end' })).toEqual({ ok: true });
      return { code, playing };
    }

    it('shows the gauges and counts started and finished rounds', async () => {
      const { playing } = await playRound();
      expect(playing).toContain('party_rooms 1\n');
      expect(playing).toContain('party_players_online 3\n');
      expect(playing).toContain('party_rounds_in_progress 1\n');
      expect(playing).toContain('party_rounds_started_total{mode="locations"} 1\n');

      const after = await metrics();
      expect(after).toContain('party_rounds_in_progress 0\n');
      expect(after).toContain('party_rounds_finished_total{mode="locations",winner="spy"} 1\n');
      expect(after).toContain('party_rounds_finished_total{mode="locations",winner="civilians"} 0\n');
    });

    it('never carries room codes, names or other labels than the fixed ones', async () => {
      const { code, playing } = await playRound();
      for (const text of [playing, await metrics()]) {
        for (const secret of [code, 'Аня', 'Борис', 'Вера']) expect(text).not.toContain(secret);
        const labelNames = [...text.matchAll(/[{,]([a-z_]+)="/g)].map((m) => m[1]);
        expect(new Set(labelNames)).toEqual(new Set(['mode', 'winner', 'kind', 'length', 'program', 'end', 'type']));
      }
    });
  });

  it('answers 404 for anything else', async () => {
    expect((await fetch(`${internalUrl}/health`)).status).toBe(404);
  });
});
