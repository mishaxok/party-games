import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import type {
  EnterRoomResult,
  RoomSettings,
  RoomView,
} from '@party/shared';
import { createApp } from '../../app.js';
import { createCompanyStore, type CompanyStore } from '../../companies/store.js';
import { openDatabase, type Database } from '../../db/database.js';
import { createPackStore, type PackStore } from '../../packs/store.js';
import type { StatsStore } from '../../stats/store.js';
import { testCatalog } from './catalog.fixture.js';
import { connectPhone, type SpyPhone } from './phone.fixture.js';

type Client = SpyPhone;

describe('companies over Socket.IO', () => {
  let app: ReturnType<typeof createApp>;
  let companies: CompanyStore;
  let packs: PackStore;
  let db: Database;
  let url: string;
  const clients: Client[] = [];

  async function start(store?: CompanyStore, stats?: StatsStore) {
    db = openDatabase(':memory:');
    companies = store ?? createCompanyStore(db);
    packs = createPackStore(db, []);
    app = createApp({ db, companies, packs, spyCatalog: testCatalog, stats });
    await new Promise<void>((resolve) => app.httpServer.listen(0, resolve));
    url = `http://localhost:${(app.httpServer.address() as AddressInfo).port}`;
  }

  /** A deploy: the server stops (every room in memory is gone), a new one starts on the same database. */
  async function restart() {
    clients.splice(0).forEach((c) => c.disconnect());
    await app.io.close();
    app = createApp({ db, companies, packs, spyCatalog: testCatalog });
    await new Promise<void>((resolve) => app.httpServer.listen(0, resolve));
    url = `http://localhost:${(app.httpServer.address() as AddressInfo).port}`;
  }

  afterEach(async () => {
    clients.splice(0).forEach((c) => c.disconnect());
    await app.io.close();
  });

  function newClient(): Client {
    const client: Client = connectPhone(url);
    clients.push(client);
    return client;
  }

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

  function entered(result: EnterRoomResult) {
    if (!result.ok) throw new Error(result.error);
    return result;
  }

  const hostOf = (room: RoomView) => room.players.find((p) => p.isHost)?.name;

  /** Alice creates a room, Bob joins, Alice pins it. */
  async function pinnedRoom() {
    const alice = newClient();
    const { room } = entered(await alice.emitWithAck('room:create', { name: 'Alice', game: 'spy' }));
    const bob = newClient();
    entered(await bob.emitWithAck('room:join', { code: room.code, name: 'Bob' }));
    const bobSees = stateWhere(bob, (r) => r.company !== null);
    const pinned = await alice.emitWithAck('room:pin', { name: ' Пятничные ' });
    if (!pinned.ok) throw new Error(pinned.error);
    return { code: room.code, alice, bob, ownerToken: pinned.ownerToken, bobSees };
  }

  it('the host pins the room: a new owner token, the name for everyone, the code in the database', async () => {
    await start();
    const { code, bob, ownerToken, bobSees } = await pinnedRoom();
    expect(ownerToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect((await bobSees).company).toEqual({ name: 'Пятничные', isOwner: false });
    expect(companies.get(code)?.name).toBe('Пятничные');

    expect(await bob.emitWithAck('room:pin', { name: 'Другие' })).toEqual({ ok: false, error: 'NOT_HOST' });
  });

  it('keeps the owner token the browser already has (the one of its packs)', async () => {
    await start();
    const alice = newClient();
    entered(await alice.emitWithAck('room:create', { name: 'Alice', game: 'spy' }));
    const token = 'x'.repeat(43);
    expect(await alice.emitWithAck('room:pin', { name: 'Пятничные', ownerToken: token })).toEqual({
      ok: true,
      ownerToken: token,
    });
    expect(await alice.emitWithAck('room:pin', { name: 'Ещё', ownerToken: token })).toEqual({
      ok: false,
      error: 'ALREADY_PINNED',
    });
  });

  it('refuses a bad name and players outside a room', async () => {
    await start();
    const alice = newClient();
    expect(await alice.emitWithAck('room:pin', { name: 'Пятничные' })).toEqual({ ok: false, error: 'NOT_IN_ROOM' });
    entered(await alice.emitWithAck('room:create', { name: 'Alice', game: 'spy' }));
    expect(await alice.emitWithAck('room:pin', { name: '  ' })).toEqual({ ok: false, error: 'INVALID_COMPANY_NAME' });
  });

  it('the code always works: an empty company room opens again, and the owner takes the host role', async () => {
    await start();
    const { code, alice, bob, ownerToken } = await pinnedRoom();
    alice.emit('room:leave');
    bob.emit('room:leave');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(app.rooms.rooms()).toBe(0);

    // Carol comes first: the room opens again with its name, and she is the host for now.
    const carol = newClient();
    const opened = entered(await carol.emitWithAck('room:join', { code, name: 'Carol' }));
    expect(opened.room.company).toEqual({ name: 'Пятничные', isOwner: false });
    expect(hostOf(opened.room)).toBe('Carol');

    // A wrong token is just a player; the owner's token makes Alice the host.
    const dave = newClient();
    const daveIn = entered(await dave.emitWithAck('room:join', { code, name: 'Dave', ownerToken: 'y'.repeat(43) }));
    expect(hostOf(daveIn.room)).toBe('Carol');
    const carolSees = stateWhere(carol, (r) => r.players.length === 3);
    const back = entered(await newClient().emitWithAck('room:join', { code, name: 'Alice', ownerToken }));
    expect(hostOf(back.room)).toBe('Alice');
    expect(hostOf(await carolSees)).toBe('Alice');
  });

  it('the owner opening the empty room is its host', async () => {
    await start();
    const { code, alice, bob, ownerToken } = await pinnedRoom();
    alice.emit('room:leave');
    bob.emit('room:leave');
    await new Promise((resolve) => setTimeout(resolve, 50));
    const back = entered(await newClient().emitWithAck('room:join', { code, name: 'Alice', ownerToken }));
    expect(back.room.players).toHaveLength(1);
    expect(hostOf(back.room)).toBe('Alice');
  });

  it('only the owner deletes the company: the room goes on, the code is gone once everyone leaves', async () => {
    await start();
    const { code, alice, bob } = await pinnedRoom();
    expect(await bob.emitWithAck('company:delete')).toEqual({ ok: false, error: 'NOT_OWNER' });
    expect(await newClient().emitWithAck('company:delete')).toEqual({ ok: false, error: 'NOT_IN_ROOM' });

    const bobSees = stateWhere(bob, (r) => r.company === null);
    expect(await alice.emitWithAck('company:delete')).toEqual({ ok: true });
    expect(companies.get(code)).toBeUndefined();
    expect((await bobSees).players.map((p) => p.name)).toEqual(['Alice', 'Bob']); // still playing together
    expect(await alice.emitWithAck('company:delete')).toEqual({ ok: false, error: 'NOT_PINNED' });

    alice.emit('room:leave');
    bob.emit('room:leave');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(await newClient().emitWithAck('room:join', { code, name: 'Carol' })).toEqual({
      ok: false,
      error: 'ROOM_NOT_FOUND',
    });
  });

  it('only the owner is told they own it', async () => {
    await start();
    const alice = newClient();
    const { room } = entered(await alice.emitWithAck('room:create', { name: 'Alice', game: 'spy' }));
    const bob = newClient();
    entered(await bob.emitWithAck('room:join', { code: room.code, name: 'Bob' }));
    const aliceSees = stateWhere(alice, (r) => r.company !== null);
    const bobSees = stateWhere(bob, (r) => r.company !== null);
    await alice.emitWithAck('room:pin', { name: 'Пятничные' });
    expect((await aliceSees).company).toEqual({ name: 'Пятничные', isOwner: true });
    expect((await bobSees).company).toEqual({ name: 'Пятничные', isOwner: false });
  });

  it("a new room never gets a company's code", async () => {
    // Every code is a company's, except those starting with Z.
    const taken = { code: '', name: 'Чужие', ownerTokenHash: '', createdAt: '', lastGame: null };
    await start({
      get: (code) => (code.startsWith('Z') ? undefined : { ...taken, code }),
      create: () => ({ ok: false, error: 'CODE_TAKEN' }),
      remove: () => false,
      saveSettings: () => {},
      settingsOf: () => null,
      saveMemory: () => {},
      memoryOf: () => null,
    });
    for (let i = 0; i < 5; i++) {
      const { room } = entered(await newClient().emitWithAck('room:create', { name: 'Alice', game: 'spy' }));
      expect(room.code).toMatch(/^Z/);
      expect(room.company).toBeNull();
    }
  });

  it('a round that cannot be saved does not stop the game, and is counted as an error', async () => {
    await start(undefined, {
      saveRound: () => {
        throw new Error('disk full');
      },
    });
    const { code, alice } = await pinnedRoom();
    entered(await newClient().emitWithAck('room:join', { code, name: 'Carol' }));
    expect(await alice.emitWithAck('game:start')).toEqual({ ok: true });
    const results = stateWhere(alice, (room) => room.phase === 'results');
    expect(await alice.emitWithAck('game:action', { type: 'end' })).toEqual({ ok: true });
    expect((await results).result?.winner).toBe('spy');

    const text = app.metrics.render({ rooms: 0, playersOnline: 0, roundsInProgress: 0 });
    expect(text).toContain('party_errors_total{kind="round_not_saved"} 1\n');
    expect(text).toContain('party_rounds_finished_total{mode="locations",winner="spy"} 1\n');
  });

  describe("the room's settings", () => {
    /** Everyone leaves; the room is gone from memory, only the company is left. */
    async function everyoneLeaves(...clients: Client[]) {
      for (const client of clients) client.emit('room:leave');
      await expect.poll(() => app.rooms.rooms()).toBe(0);
    }

    const ownPack = (title: string) => ({
      type: 'locations',
      title,
      items: ['Порт', 'Вокзал', 'Рынок', 'Музей', 'Цирк'].map((text) => ({ text, roles: ['Гость'] })),
    });

    it('a company room opens again with the settings it had', async () => {
      await start();
      const { code, alice, bob } = await pinnedRoom();
      const changed: Partial<RoomSettings> = {
        mode: 'words',
        difficulty: 'hard',
        online: true,
        roundMinutes: 6,
        wordSetIds: ['tools'],
      };
      expect(await alice.emitWithAck('room:updateSettings', changed)).toEqual({ ok: true });
      await everyoneLeaves(alice, bob);

      const { room } = entered(await newClient().emitWithAck('room:join', { code, name: 'Carol' }));
      expect(room.settings).toEqual({ ...room.settings, ...changed });
      expect(room.settings.locationSetIds).toEqual(['alpha', 'beta', 'gamma']);
    });

    it('settings chosen before pinning are kept too', async () => {
      await start();
      const alice = newClient();
      const { room } = entered(await alice.emitWithAck('room:create', { name: 'Alice', game: 'spy' }));
      await alice.emitWithAck('room:updateSettings', { roundMinutes: 10 });
      expect((await alice.emitWithAck('room:pin', { name: 'Пятничные' })).ok).toBe(true);
      await everyoneLeaves(alice);

      const opened = entered(await newClient().emitWithAck('room:join', { code: room.code, name: 'Bob' }));
      expect(opened.room.settings.roundMinutes).toBe(10);
    });

    it("the owner's packs come back in a fresh copy; another host's pack does not", async () => {
      await start();
      const { code, alice, bob, ownerToken } = await pinnedRoom();
      const mine = packs.create(ownerToken, ownPack('Наши места'));
      if (!mine.ok) throw new Error(mine.error);
      expect(await alice.emitWithAck('room:addPack', { packId: mine.pack.id, ownerToken })).toEqual({ ok: true });

      // Alice leaves, Bob is the host now and brings a pack of his own.
      const bobToken = 'b'.repeat(43);
      const his = packs.create(bobToken, ownPack('Места Боба'));
      if (!his.ok) throw new Error(his.error);
      const bobIsHost = stateWhere(bob, (r) => hostOf(r) === 'Bob');
      alice.emit('room:leave');
      await bobIsHost;
      expect(await bob.emitWithAck('room:addPack', { packId: his.pack.id, ownerToken: bobToken })).toEqual({ ok: true });
      await everyoneLeaves(bob);

      // Meanwhile Alice renames her pack: the room gets the new version.
      expect(packs.update(ownerToken, mine.pack.id, ownPack('Наши места 2')).ok).toBe(true);
      const { room } = entered(await newClient().emitWithAck('room:join', { code, name: 'Carol' }));
      expect(room.customSets.map((set) => set.name)).toEqual(['Наши места 2']);
      expect(room.settings.locationSetIds).toEqual(['alpha', 'beta', 'gamma', mine.pack.id]);
    });

    it('a pack deleted since is skipped', async () => {
      await start();
      const { code, alice, bob, ownerToken } = await pinnedRoom();
      const mine = packs.create(ownerToken, ownPack('Наши места'));
      if (!mine.ok) throw new Error(mine.error);
      await alice.emitWithAck('room:addPack', { packId: mine.pack.id, ownerToken });
      await alice.emitWithAck('room:updateSettings', { locationSetIds: [mine.pack.id] });
      await everyoneLeaves(alice, bob);
      expect(packs.remove(ownerToken, mine.pack.id)).toBe(true);

      const { room } = entered(await newClient().emitWithAck('room:join', { code, name: 'Carol' }));
      expect(room.customSets).toEqual([]);
      expect(room.settings.locationSetIds).toEqual(['alpha', 'beta', 'gamma']);
    });

    it('settings that cannot be saved do not stop the game, and are counted as an error', async () => {
      const db = openDatabase(':memory:');
      const real = createCompanyStore(db);
      await start({
        ...real,
        saveSettings: () => {
          throw new Error('disk full');
        },
      });
      const { alice } = await pinnedRoom();
      expect(await alice.emitWithAck('room:updateSettings', { roundMinutes: 6 })).toEqual({ ok: true });
      expect(app.metrics.render({ rooms: 0, playersOnline: 0, roundsInProgress: 0 })).toMatch(
        /party_errors_total\{kind="settings_not_saved"\} [1-9]/,
      );
    });
  });

  describe('after a server restart', () => {
    /** What a phone keeps in localStorage after coming in (web/src/spy/session.ts). */
    const savedOf = (result: EnterRoomResult, name?: string) => {
      const { playerId, sessionToken, room } = entered(result);
      return { code: room.code, playerId, sessionToken, ...(name ? { name } : {}) };
    };

    /** Alice creates and pins a room, Bob joins; both keep their sessions. */
    async function companyBeforeRestart() {
      const alice = newClient();
      const aliceIn = await alice.emitWithAck('room:create', { name: 'Alice', game: 'spy' });
      const code = entered(aliceIn).room.code;
      const bobIn = await newClient().emitWithAck('room:join', { code, name: 'Bob' });
      const pinned = await alice.emitWithAck('room:pin', { name: 'Пятничные' });
      if (!pinned.ok) throw new Error(pinned.error);
      await alice.emitWithAck('room:updateSettings', { roundMinutes: 6 });
      return { code, alice: savedOf(aliceIn, 'Alice'), bob: savedOf(bobIn, 'Bob'), ownerToken: pinned.ownerToken };
    }

    it("phones of a company's room come back in by their names; the owner leads again", async () => {
      await start();
      const before = await companyBeforeRestart();
      await restart();
      expect(app.rooms.rooms()).toBe(0);

      // Bob's phone reconnects first: the room opens again, with its settings, and Bob is the host for now.
      const bob = newClient();
      const bobBack = entered(await bob.emitWithAck('room:resume', before.bob));
      expect(bobBack.playerId).not.toBe(before.bob.playerId); // a new player: the old one is gone
      expect(bobBack.room.company).toEqual({ name: 'Пятничные', isOwner: false });
      expect(bobBack.room.settings.roundMinutes).toBe(6);
      expect(hostOf(bobBack.room)).toBe('Bob');

      // Alice's phone: the room is there already, her place is not; she comes in, as the host.
      const bobSees = stateWhere(bob, (r) => r.players.length === 2);
      const aliceBack = entered(
        await newClient().emitWithAck('room:resume', { ...before.alice, ownerToken: before.ownerToken }),
      );
      expect(aliceBack.room.company).toEqual({ name: 'Пятничные', isOwner: true });
      expect(hostOf(aliceBack.room)).toBe('Alice');
      expect((await bobSees).players.map((p) => p.name)).toEqual(['Bob', 'Alice']);

      // The new session works like any other: a reconnect resumes the same player.
      const again = entered(
        await newClient().emitWithAck('room:resume', { ...savedOf(bobBack, 'Bob') }),
      );
      expect(again.playerId).toBe(bobBack.playerId);
    });

    it('an ordinary room is over, and an old session without a name cannot come back by it', async () => {
      await start();
      const before = await companyBeforeRestart();
      const plain = await newClient().emitWithAck('room:create', { name: 'Carol', game: 'spy' });
      await restart();

      expect(await newClient().emitWithAck('room:resume', savedOf(plain, 'Carol'))).toEqual({
        ok: false,
        error: 'ROOM_NOT_FOUND',
      });
      const { name: _, ...withoutName } = before.bob;
      expect(await newClient().emitWithAck('room:resume', withoutName)).toEqual({ ok: false, error: 'ROOM_NOT_FOUND' });
      expect(app.rooms.rooms()).toBe(0);
    });

    it('the name is taken by now: the phone is told so', async () => {
      await start();
      const before = await companyBeforeRestart();
      await restart();
      entered(await newClient().emitWithAck('room:join', { code: before.code, name: 'bob' }));
      expect(await newClient().emitWithAck('room:resume', before.bob)).toEqual({ ok: false, error: 'NAME_TAKEN' });
    });
  });
});
