import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import type { RoomView, SpyClientToServerEvents, SpyServerToClientEvents } from '@party/shared';
import { createApp } from '../app.js';

type Client = Socket<SpyServerToClientEvents, SpyClientToServerEvents>;

describe('spy rooms over Socket.IO', () => {
  let app: ReturnType<typeof createApp>;
  let url: string;
  const clients: Client[] = [];

  beforeEach(async () => {
    app = createApp();
    await new Promise<void>((resolve) => app.httpServer.listen(0, resolve));
    const { port } = app.httpServer.address() as AddressInfo;
    url = `http://localhost:${port}/spy`;
  });

  afterEach(async () => {
    clients.splice(0).forEach((c) => c.disconnect());
    await app.io.close();
  });

  function newClient(): Client {
    const client: Client = connect(url, { transports: ['websocket'], forceNew: true });
    clients.push(client);
    return client;
  }

  function nextState(client: Client): Promise<RoomView> {
    return new Promise((resolve) => client.once('room:state', resolve));
  }

  it('creates a room and lets a second player join by code', async () => {
    const host = newClient();
    const created = await host.emitWithAck('room:create', { name: 'Alice' });
    if (!created.ok) throw new Error(created.error);
    expect(created.room.code).toMatch(/^[A-Z]{4}$/);

    const hostSees = nextState(host);
    const guest = newClient();
    const joined = await guest.emitWithAck('room:join', { code: created.room.code, name: 'Bob' });
    if (!joined.ok) throw new Error(joined.error);

    const names = (await hostSees).players.map((p) => p.name);
    expect(names).toEqual(['Alice', 'Bob']);
    expect(joined.room.players.map((p) => p.isHost)).toEqual([true, false]);
  });

  it('reports a missing room', async () => {
    const result = await newClient().emitWithAck('room:join', { code: 'ZZZZ', name: 'Bob' });
    expect(result).toEqual({ ok: false, error: 'ROOM_NOT_FOUND' });
  });

  it('rejects an empty name', async () => {
    const result = await newClient().emitWithAck('room:create', { name: '  ' });
    expect(result).toEqual({ ok: false, error: 'INVALID_NAME' });
  });

  it('gives the host role to the next player when the host disconnects', async () => {
    const host = newClient();
    const created = await host.emitWithAck('room:create', { name: 'Alice' });
    if (!created.ok) throw new Error(created.error);
    const guest = newClient();
    await guest.emitWithAck('room:join', { code: created.room.code, name: 'Bob' });

    const guestSees = nextState(guest);
    host.disconnect();
    expect((await guestSees).players).toEqual([
      expect.objectContaining({ name: 'Bob', isHost: true }),
    ]);
  });
});
