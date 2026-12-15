import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import type { RoomView, SpyClientToServerEvents, SpyServerToClientEvents } from '@party/shared';
import { createApp } from '../app.js';
import { testCatalog } from './catalog.fixture.js';

type Client = Socket<SpyServerToClientEvents, SpyClientToServerEvents>;

describe('spy rooms over Socket.IO', () => {
  let app: ReturnType<typeof createApp>;
  let url: string;
  const clients: Client[] = [];

  beforeEach(async () => {
    app = createApp({ spyCatalog: testCatalog });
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

  /** First state that matches: skips late updates that were already on their way. */
  function stateWhere(client: Client, matches: (room: RoomView) => boolean): Promise<RoomView> {
    return new Promise((resolve) => {
      const listener = (room: RoomView) => {
        if (!matches(room)) return;
        client.off('room:state', listener);
        resolve(room);
      };
      client.on('room:state', listener);
    });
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

  it('sends the location sets on entering a room', async () => {
    const created = await newClient().emitWithAck('room:create', { name: 'Alice' });
    if (!created.ok) throw new Error(created.error);
    expect(created.locationSets.map((set) => set.id)).toEqual(['alpha', 'beta', 'gamma']);
    expect(created.room.settings).toEqual({ roundMinutes: 8, locationSetIds: ['alpha', 'beta', 'gamma'] });
  });

  it('broadcasts settings changed by the host and refuses other players', async () => {
    const host = newClient();
    const created = await host.emitWithAck('room:create', { name: 'Alice' });
    if (!created.ok) throw new Error(created.error);
    const guest = newClient();
    await guest.emitWithAck('room:join', { code: created.room.code, name: 'Bob' });

    const guestSees = nextState(guest);
    const update = await host.emitWithAck('room:updateSettings', { roundMinutes: 6, locationSetIds: ['beta'] });
    expect(update).toEqual({ ok: true });
    expect((await guestSees).settings).toEqual({ roundMinutes: 6, locationSetIds: ['beta'] });

    expect(await guest.emitWithAck('room:updateSettings', { roundMinutes: 10 })).toEqual({
      ok: false,
      error: 'NOT_HOST',
    });
  });

  it('refuses settings from a player outside any room', async () => {
    expect(await newClient().emitWithAck('room:updateSettings', { roundMinutes: 6 })).toEqual({
      ok: false,
      error: 'NOT_IN_ROOM',
    });
  });

  async function roomOfThree(): Promise<{ host: Client; guests: Client[]; code: string }> {
    const host = newClient();
    const created = await host.emitWithAck('room:create', { name: 'Alice' });
    if (!created.ok) throw new Error(created.error);
    const guests = [newClient(), newClient()];
    for (const [i, guest] of guests.entries()) {
      const joined = await guest.emitWithAck('room:join', { code: created.room.code, name: `Guest${i}` });
      if (!joined.ok) throw new Error(joined.error);
    }
    return { host, guests, code: created.room.code };
  }

  it('deals a private card to every player when the host starts', async () => {
    const { host, guests } = await roomOfThree();
    const everyone = [host, ...guests];
    const states = everyone.map((c) => stateWhere(c, (room) => room.phase === 'playing'));

    expect(await host.emitWithAck('game:start')).toEqual({ ok: true });
    const views = await Promise.all(states);

    expect(views.every((v) => v.phase === 'playing' && v.roundNumber === 1)).toBe(true);
    const spies = views.filter((v) => v.card?.isSpy);
    const civilians = views.flatMap((v) => (v.card && !v.card.isSpy ? [v.card] : []));
    expect(spies).toHaveLength(1);
    expect(civilians).toHaveLength(2);
    expect(new Set(civilians.map((c) => c.location)).size).toBe(1);
    // The spy's message must not contain the real location.
    expect(JSON.stringify(spies[0])).not.toContain(`"location"`);
  });

  it('lets only the host start and nobody join mid-round', async () => {
    const { host, guests, code } = await roomOfThree();
    expect(await guests[0]!.emitWithAck('game:start')).toEqual({ ok: false, error: 'NOT_HOST' });

    await host.emitWithAck('game:start');
    expect(await newClient().emitWithAck('room:join', { code, name: 'Late' })).toEqual({
      ok: false,
      error: 'GAME_IN_PROGRESS',
    });
  });

  it('returns everyone to the lobby when the host ends the round', async () => {
    const { host, guests } = await roomOfThree();
    const started = stateWhere(guests[0]!, (room) => room.phase === 'playing');
    await host.emitWithAck('game:start');
    await started;

    const guestSees = stateWhere(guests[0]!, (room) => room.phase === 'lobby');
    expect(await host.emitWithAck('game:end')).toEqual({ ok: true });
    expect(await guestSees).toMatchObject({ card: null, roundNumber: 1 });
  });

  it('tells everyone when the round ends and who asks first', async () => {
    const { host, guests } = await roomOfThree();
    const everyone = [host, ...guests];
    const states = everyone.map((c) => stateWhere(c, (room) => room.phase === 'playing'));

    const before = Date.now();
    await host.emitWithAck('game:start');
    const views = await Promise.all(states);

    const rounds = views.map((v) => v.round);
    expect(new Set(rounds.map((r) => JSON.stringify(r))).size).toBe(1); // identical for all
    const round = rounds[0]!;
    expect(round.durationMs).toBe(8 * 60_000);
    expect(round.endsAt).toBeGreaterThanOrEqual(before + round.durationMs);
    expect(round.endsAt).toBeLessThanOrEqual(Date.now() + round.durationMs);
    expect(views[0]!.players.map((p) => p.id)).toContain(round.firstAskerId);
  });

  it('answers clock:sync with the server time', async () => {
    const before = Date.now();
    const serverTime = await newClient().emitWithAck('clock:sync');
    expect(serverTime).toBeGreaterThanOrEqual(before);
    expect(serverTime).toBeLessThanOrEqual(Date.now());
  });
});
