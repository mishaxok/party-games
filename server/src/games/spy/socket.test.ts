import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RoomSettings, RoomView } from '@party/shared';
import { createApp } from '../../app.js';
import { openDatabase } from '../../db/database.js';
import { createPackStore, type PackStore } from '../../packs/store.js';
import { testCatalog } from './catalog.fixture.js';
import { connectPhone, type SpyPhone } from './phone.fixture.js';

type Client = SpyPhone;

/** Short grace period so tests don't wait 5 minutes. */
const GRACE_MS = 200;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('spy rooms over Socket.IO', () => {
  let app: ReturnType<typeof createApp>;
  let packs: PackStore;
  let url: string;
  const clients: Client[] = [];

  beforeEach(async () => {
    const db = openDatabase(':memory:');
    packs = createPackStore(db, []);
    app = createApp({ db, packs, spyCatalog: testCatalog, reconnectGraceMs: GRACE_MS });
    await new Promise<void>((resolve) => app.httpServer.listen(0, resolve));
    const { port } = app.httpServer.address() as AddressInfo;
    url = `http://localhost:${port}`;
  });

  afterEach(async () => {
    clients.splice(0).forEach((c) => c.disconnect());
    await app.io.close();
  });

  function newClient(): Client {
    const client: Client = connectPhone(url);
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
    const created = await host.emitWithAck('room:create', { name: 'Alice', game: 'spy' });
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

  it('names the built-in sets in the language of each player, also after changing it', async () => {
    const text = (ru: string, uk: string, en: string) => ({ ru, uk, en });
    const translated = {
      sets: [
        {
          id: 'sea',
          name: text('Море', 'Море', 'Sea'),
          locations: [{ name: text('Маяк', 'Маяк', 'Lighthouse'), roles: ['R1'], category: text('Море', 'Море', 'Sea') }],
        },
      ],
      wordSets: [{ id: 'food', name: text('Еда', 'Їжа', 'Food'), words: [] }],
    };
    const other = createApp({ db: openDatabase(':memory:'), spyCatalog: translated });
    await new Promise<void>((resolve) => other.httpServer.listen(0, resolve));
    url = `http://localhost:${(other.httpServer.address() as AddressInfo).port}`;
    try {
      const host = newClient();
      const created = await host.emitWithAck('room:create', { name: 'Ann', game: 'spy', lang: 'en' });
      if (!created.ok) throw new Error(created.error);
      expect([created.locationSets[0]!.name, created.wordSets[0]!.name]).toEqual(['Sea', 'Food']);

      // No language (a page opened before the update) or nonsense: Russian.
      const guest = newClient();
      const joined = await guest.emitWithAck('room:join', { code: created.room.code, name: 'Bob', lang: 'xx' as 'en' });
      if (!joined.ok) throw new Error(joined.error);
      expect(joined.wordSets[0]!.name).toBe('Еда');

      const changed = await guest.emitWithAck('player:setLang', { lang: 'uk' });
      expect(changed).toMatchObject({ ok: true, wordSets: [{ id: 'food', name: 'Їжа' }] });

      // Coming back brings the language too.
      const { playerId, sessionToken } = joined;
      const back = await newClient().emitWithAck('room:resume', { code: created.room.code, playerId, sessionToken, lang: 'en' });
      expect(back).toMatchObject({ ok: true, wordSets: [{ name: 'Food' }] });

      expect(await newClient().emitWithAck('player:setLang', { lang: 'uk' })).toEqual({ ok: false, error: 'NOT_IN_ROOM' });
    } finally {
      clients.splice(0).forEach((c) => c.disconnect());
      await other.io.close();
    }
  });

  it('reports a missing room', async () => {
    const result = await newClient().emitWithAck('room:join', { code: 'ZZZZ', name: 'Bob' });
    expect(result).toEqual({ ok: false, error: 'ROOM_NOT_FOUND' });
  });

  it('rejects an empty name', async () => {
    const result = await newClient().emitWithAck('room:create', { name: '  ', game: 'spy' });
    expect(result).toEqual({ ok: false, error: 'INVALID_NAME' });
  });

  it('gives the host role to the next player when the host leaves', async () => {
    const host = newClient();
    const created = await host.emitWithAck('room:create', { name: 'Alice', game: 'spy' });
    if (!created.ok) throw new Error(created.error);
    const guest = newClient();
    await guest.emitWithAck('room:join', { code: created.room.code, name: 'Bob' });

    const guestSees = stateWhere(guest, (room) => room.players.length === 1);
    host.emit('room:leave');
    expect((await guestSees).players).toEqual([
      expect.objectContaining({ name: 'Bob', isHost: true }),
    ]);
  });

  it('sends the location and word sets on entering a room', async () => {
    const created = await newClient().emitWithAck('room:create', { name: 'Alice', game: 'spy' });
    if (!created.ok) throw new Error(created.error);
    expect(created.locationSets.map((set) => set.id)).toEqual(['alpha', 'beta', 'gamma']);
    expect(created.wordSets).toEqual([
      { id: 'fruit', name: 'Фрукты', wordCount: 3 },
      { id: 'tools', name: 'Инструменты', wordCount: 1 },
    ]);
    expect(created.room.settings).toEqual({
      mode: 'locations',
      difficulty: 'normal',
      online: false,
      roundMinutes: 8,
      locationSetIds: ['alpha', 'beta', 'gamma'],
      wordSetIds: ['fruit', 'tools'],
    });
  });

  it('broadcasts settings changed by the host and refuses other players', async () => {
    const host = newClient();
    const created = await host.emitWithAck('room:create', { name: 'Alice', game: 'spy' });
    if (!created.ok) throw new Error(created.error);
    const guest = newClient();
    await guest.emitWithAck('room:join', { code: created.room.code, name: 'Bob' });

    const guestSees = nextState(guest);
    const update = await host.emitWithAck('room:updateSettings', { roundMinutes: 6, locationSetIds: ['beta'] });
    expect(update).toEqual({ ok: true });
    expect((await guestSees).settings).toMatchObject({ roundMinutes: 6, locationSetIds: ['beta'] });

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
    const created = await host.emitWithAck('room:create', { name: 'Alice', game: 'spy' });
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
    const civilians = views.flatMap((v) => (v.card?.mode === 'locations' && !v.card.isSpy ? [v.card] : []));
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

  it('shows everyone the results when the host ends the round', async () => {
    const { host, guests } = await roomOfThree();
    const started = stateWhere(guests[0]!, (room) => room.phase === 'playing');
    await host.emitWithAck('game:start');
    await started;

    const guestSees = stateWhere(guests[0]!, (room) => room.phase === 'results');
    expect(await host.emitWithAck('game:action', { type: 'end' })).toEqual({ ok: true });
    const view = await guestSees;
    expect(view).toMatchObject({ card: null, round: null, roundNumber: 1 });
    expect(view.result).toMatchObject({ winner: 'spy', outcome: { kind: 'no-decision' } });

    const lobby = stateWhere(guests[0]!, (room) => room.phase === 'lobby');
    expect(await host.emitWithAck('game:action', { type: 'toLobby' })).toEqual({ ok: true });
    expect((await lobby).result).toBeNull();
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

  /** Starts a round and tells which client got the spy card. */
  async function startedRound() {
    const { host, guests } = await roomOfThree();
    const everyone = [host, ...guests];
    const states = everyone.map((c) => stateWhere(c, (room) => room.phase === 'playing'));
    await host.emitWithAck('game:start');
    const views = await Promise.all(states);
    const spyIndex = views.findIndex((v) => v.card?.isSpy);
    // Players are listed in join order, which is the order of the clients.
    const playerIds = views[0]!.players.map((p) => p.id);
    return { everyone, views, spyIndex, playerIds };
  }

  it('passes the turn to whoever the asker asked, and everyone sees it', async () => {
    const { everyone, views, playerIds } = await startedRound();
    const askerIndex = playerIds.indexOf(views[0]!.round!.askerId);
    const targetIndex = (askerIndex + 1) % 3;
    const asker = everyone[askerIndex]!;
    const target = everyone[targetIndex]!;

    expect(await target.emitWithAck('game:action', { type: 'ask', targetId: playerIds[askerIndex]! })).toEqual({
      ok: false,
      error: 'NOT_YOUR_TURN',
    });

    // Chosen: everyone sees who is being asked, the turn stays.
    const chosen = everyone.map((c) => stateWhere(c, (room) => room.round?.askingId === playerIds[targetIndex]));
    expect(await asker.emitWithAck('game:action', { type: 'ask', targetId: playerIds[targetIndex]! })).toEqual({ ok: true });
    for (const view of await Promise.all(chosen)) {
      expect(view.round).toMatchObject({ askerId: playerIds[askerIndex], turnCount: 0 });
    }

    const seen = everyone.map((c) => stateWhere(c, (room) => room.round?.turnCount === 1));
    expect(await target.emitWithAck('game:action', { type: 'asked' })).toEqual({ ok: false, error: 'NOT_YOUR_TURN' });
    expect(await asker.emitWithAck('game:action', { type: 'asked' })).toEqual({ ok: true });
    for (const view of await Promise.all(seen)) {
      expect(view.round).toMatchObject({ askerId: playerIds[targetIndex], askedById: playerIds[askerIndex] });
    }
    // No asking right back.
    expect(await target.emitWithAck('game:action', { type: 'ask', targetId: playerIds[askerIndex]! })).toEqual({
      ok: false,
      error: 'INVALID_TARGET',
    });
  });

  it('online: everyone sees the question and the answer, then the turn passes', async () => {
    const { host, guests } = await roomOfThree();
    const everyone = [host, ...guests];
    expect(await host.emitWithAck('room:updateSettings', { online: true })).toEqual({ ok: true });
    const playing = everyone.map((c) => stateWhere(c, (room) => room.phase === 'playing'));
    await host.emitWithAck('game:start');
    const views = await Promise.all(playing);
    const playerIds = views[0]!.players.map((p) => p.id);
    const askerIndex = playerIds.indexOf(views[0]!.round!.askerId);
    const targetIndex = (askerIndex + 1) % 3;
    const otherIndex = (askerIndex + 2) % 3;
    const [asker, target, other] = [everyone[askerIndex]!, everyone[targetIndex]!, everyone[otherIndex]!];

    // Live taps don't work online.
    expect(await asker.emitWithAck('game:action', { type: 'ask', targetId: playerIds[targetIndex]! })).toEqual({
      ok: false,
      error: 'NOT_IN_THIS_MODE',
    });

    const asked = everyone.map((c) => stateWhere(c, (room) => room.round?.feed.length === 1));
    const question = { targetId: playerIds[targetIndex]!, text: 'Что у тебя под ногами?' };
    expect(await asker.emitWithAck('game:action', { type: 'question', ...question })).toEqual({ ok: true });
    for (const view of await Promise.all(asked)) {
      expect(view.round).toMatchObject({
        waitingForId: playerIds[targetIndex],
        feed: [{ question: 'Что у тебя под ногами?', answer: null }],
      });
    }

    expect(await other.emitWithAck('game:action', { type: 'answer', text: 'Песок' })).toEqual({ ok: false, error: 'NOT_ASKED' });
    const answered = everyone.map((c) => stateWhere(c, (room) => room.round?.turnCount === 1));
    expect(await target.emitWithAck('game:action', { type: 'answer', text: 'Песок' })).toEqual({ ok: true });
    for (const view of await Promise.all(answered)) {
      expect(view.round).toMatchObject({
        askerId: playerIds[targetIndex],
        waitingForId: null,
        feed: [{ question: 'Что у тебя под ногами?', answer: 'Песок' }],
      });
    }

    // The round ends: the texts are gone.
    const results = stateWhere(host, (room) => room.phase === 'results');
    await host.emitWithAck('game:action', { type: 'end' });
    expect(JSON.stringify(await results)).not.toContain('Песок');
  });

  it('a majority votes for the spy, who misses the last chance: the round ends with results', async () => {
    const { everyone, views, spyIndex, playerIds } = await startedRound();
    const spyId = playerIds[spyIndex]!;
    const voters = everyone.filter((_, i) => i !== spyIndex);

    const caught = everyone.map((c) => stateWhere(c, (room) => room.round?.lastChance != null));
    for (const voter of voters) {
      expect(await voter.emitWithAck('game:action', { type: 'vote', suspectId: spyId })).toEqual({ ok: true });
    }
    for (const view of await Promise.all(caught)) expect(view.round!.lastChance).toMatchObject({ spyId });

    const results = stateWhere(everyone[0]!, (room) => room.phase === 'results');
    const { card } = views[spyIndex]!;
    const civilian = views[(spyIndex + 1) % 3]!.card;
    if (!card?.isSpy || civilian?.mode !== 'locations' || civilian.isSpy) throw new Error('unexpected cards');
    const wrong = card.choices!.find((name) => name !== civilian.location)!;
    expect(await everyone[spyIndex]!.emitWithAck('game:action', { type: 'guess', guess: wrong })).toEqual({ ok: true });
    expect((await results).result).toMatchObject({ winner: 'civilians', outcome: { kind: 'spy-caught' } });
  });

  it("lets the spy guess and refuses other players' guesses", async () => {
    const { everyone, views, spyIndex } = await startedRound();
    const civilianIndex = (spyIndex + 1) % 3;
    const civilian = everyone[civilianIndex]!;
    const card = views[spyIndex]!.card;
    const civilianCard = views[civilianIndex]!.card;
    if (card?.mode !== 'locations' || !card.isSpy || civilianCard?.mode !== 'locations' || civilianCard.isSpy) {
      throw new Error('unexpected cards');
    }

    expect(await civilian.emitWithAck('game:action', { type: 'guess', guess: card.choices![0]! })).toEqual({
      ok: false,
      error: 'NOT_SPY',
    });

    const results = stateWhere(civilian, (room) => room.phase === 'results');
    expect(await everyone[spyIndex]!.emitWithAck('game:action', { type: 'guess', guess: card.choices![0]! })).toEqual({
      ok: true,
    });
    const { result } = await results;
    expect(result?.outcome.kind).toMatch(/^spy-(guessed|missed)$/);
    expect(result?.location).toBe(civilianCard.location);
  });

  describe('reconnecting', () => {
    async function hostAndGuest() {
      const host = newClient();
      const created = await host.emitWithAck('room:create', { name: 'Alice', game: 'spy' });
      if (!created.ok) throw new Error(created.error);
      const guest = newClient();
      const joined = await guest.emitWithAck('room:join', { code: created.room.code, name: 'Bob' });
      if (!joined.ok) throw new Error(joined.error);
      const saved = { code: created.room.code, playerId: joined.playerId, sessionToken: joined.sessionToken };
      return { host, guest, saved };
    }

    it('keeps the place of a player who lost the connection and shows them offline', async () => {
      const { host, guest } = await hostAndGuest();
      const hostSees = stateWhere(host, (room) => room.players.some((p) => !p.connected));
      guest.disconnect();
      const view = await hostSees;
      expect(view.players.map((p) => [p.name, p.connected])).toEqual([
        ['Alice', true],
        ['Bob', false],
      ]);
    });

    it('brings the player back with the same id, and others see them online again', async () => {
      const { host, guest, saved } = await hostAndGuest();
      const offline = stateWhere(host, (room) => room.players.some((p) => !p.connected));
      guest.disconnect();
      await offline;

      const online = stateWhere(host, (room) => room.players.every((p) => p.connected));
      const resumed = await newClient().emitWithAck('room:resume', saved);
      expect(resumed).toMatchObject({ ok: true, playerId: saved.playerId, sessionToken: saved.sessionToken });
      expect((await online).players).toHaveLength(2);
    });

    it('gives back the same card mid-round', async () => {
      const { host, guest, saved } = await hostAndGuest();
      const third = newClient();
      await third.emitWithAck('room:join', { code: saved.code, name: 'Carol' });
      const dealt = stateWhere(guest, (room) => room.phase === 'playing');
      await host.emitWithAck('game:start');
      const before = await dealt;

      guest.disconnect();
      await sleep(50);
      const resumed = await newClient().emitWithAck('room:resume', saved);
      if (!resumed.ok) throw new Error(resumed.error);
      expect(resumed.room.phase).toBe('playing');
      expect(resumed.room.card).toEqual(before.card);
    });

    it('refuses a wrong token or an unknown room', async () => {
      const { saved } = await hostAndGuest();
      const client = newClient();
      expect(await client.emitWithAck('room:resume', { ...saved, sessionToken: 'guess' })).toEqual({
        ok: false,
        error: 'SESSION_NOT_FOUND',
      });
      expect(await client.emitWithAck('room:resume', { ...saved, code: 'ZZZZ' })).toEqual({
        ok: false,
        error: 'ROOM_NOT_FOUND',
      });
    });

    it('never sends one player the token of another', async () => {
      const { host, saved } = await hostAndGuest();
      const seen: string[] = [];
      host.on('room:state', (room) => seen.push(JSON.stringify(room)));
      await host.emitWithAck('room:updateSettings', { roundMinutes: 6 });
      await sleep(20);
      expect(seen.length).toBeGreaterThan(0);
      expect(seen.join()).not.toContain(saved.sessionToken);
    });

    it('drops a player who stays offline longer than the grace period', async () => {
      const { host, guest } = await hostAndGuest();
      const gone = stateWhere(host, (room) => room.players.length === 1);
      guest.disconnect();
      expect((await gone).players.map((p) => p.name)).toEqual(['Alice']);
    });

    it('a resumed player is not dropped when the old grace period runs out', async () => {
      const { host, guest, saved } = await hostAndGuest();
      guest.disconnect();
      await sleep(50);
      await newClient().emitWithAck('room:resume', saved);
      await sleep(GRACE_MS * 2);

      // Any change makes the server send the room again: Bob must still be in it.
      const next = nextState(host);
      await host.emitWithAck('room:updateSettings', { roundMinutes: 6 });
      expect((await next).players.map((p) => [p.name, p.connected])).toEqual([
        ['Alice', true],
        ['Bob', true],
      ]);
    });

    it('ends the old connection when the same player comes back elsewhere', async () => {
      const { guest, saved } = await hostAndGuest();
      const ended = new Promise((resolve) => guest.once('session:ended', resolve));
      const resumed = await newClient().emitWithAck('room:resume', saved);
      expect(resumed.ok).toBe(true);
      expect(await ended).toBe('replaced');
      // The old tab can no longer act for the player.
      expect(await guest.emitWithAck('game:action', { type: 'vote', suspectId: null })).toEqual({ ok: false, error: 'NOT_IN_ROOM' });
    });

    it('frees the place at once when the player leaves on purpose', async () => {
      const { host, guest, saved } = await hostAndGuest();
      const gone = stateWhere(host, (room) => room.players.length === 1);
      guest.emit('room:leave');
      await gone;
      expect(await newClient().emitWithAck('room:resume', saved)).toEqual({ ok: false, error: 'SESSION_NOT_FOUND' });
    });
  });

  it('warns every connected phone before the server stops', async () => {
    const host = newClient();
    const created = await host.emitWithAck('room:create', { name: 'Аня', game: 'spy' });
    if (!created.ok) throw new Error(created.error);
    const lobbyGuest = newClient();
    const onHome = newClient(); // not in a room yet: still told
    await lobbyGuest.emitWithAck('room:join', { code: created.room.code, name: 'Борис' });
    await new Promise((resolve) => onHome.connected ? resolve(null) : onHome.once('connect', () => resolve(null)));

    const warned = [host, lobbyGuest, onHome].map(
      (c) => new Promise<void>((resolve) => c.once('server:restarting', () => resolve())),
    );
    app.rooms.announceRestart();
    await Promise.all(warned);
  });

  describe("a host's own pack", () => {
    const OWNER = 'o'.repeat(43);
    const STRANGER = 's'.repeat(43);
    const roles = ['Призрак', 'Кот'];

    function ownPack(type: 'locations' | 'words' = 'locations') {
      const items =
        type === 'locations'
          ? ['Чердак', 'Подвал', 'Сарай', 'Гараж', 'Баня'].map((text) => ({ text, roles }))
          : ['Чердак', 'Подвал', 'Сарай', 'Гараж', 'Баня'].map((text) => ({ text }));
      const result = packs.create(OWNER, { type, title: 'Дача', lang: 'ru', items });
      if (!result.ok) throw new Error(result.error);
      return result.pack;
    }

    it('lets the host bring it in and deals from it; guests see only its name and size', async () => {
      const pack = ownPack();
      const { host, guests } = await roomOfThree();

      const guestSees = stateWhere(guests[0]!, (room) => room.customSets.length > 0);
      expect(await host.emitWithAck('room:addPack', { packId: pack.id, ownerToken: OWNER })).toEqual({ ok: true });
      const view = await guestSees;
      expect(view.customSets).toEqual([{ id: pack.id, name: 'Дача', locationCount: 5 }]);
      expect(view.settings.locationSetIds).toEqual(['alpha', 'beta', 'gamma', pack.id]);
      expect(JSON.stringify(view)).not.toContain('Чердак');

      expect(await host.emitWithAck('room:updateSettings', { locationSetIds: [pack.id] })).toEqual({ ok: true });
      const cards = Promise.all([host, ...guests].map((c) => stateWhere(c, (room) => room.card !== null)));
      expect(await host.emitWithAck('game:start')).toEqual({ ok: true });
      for (const room of await cards) {
        const card = room.card!;
        if (card.mode !== 'locations') throw new Error('a locations round expected');
        if (card.isSpy) {
          expect(card.choices).toEqual(['Баня', 'Гараж', 'Подвал', 'Сарай', 'Чердак']);
        } else {
          expect(['Чердак', 'Подвал', 'Сарай', 'Гараж', 'Баня']).toContain(card.location);
          expect(roles).toContain(card.role);
        }
      }
    });

    it('refuses a pack of questions: they are for another game', async () => {
      const items = ['Кто опоздает?', 'Кто уснёт?', 'Кто споёт?', 'Кто забудет?', 'Кто уйдёт?'].map((text) => ({ text }));
      const questions = packs.create(OWNER, { type: 'questions', title: 'Наши', items });
      if (!questions.ok) throw new Error(questions.error);
      const { host } = await roomOfThree();
      expect(await host.emitWithAck('room:addPack', { packId: questions.pack.id, ownerToken: OWNER })).toEqual({ ok: false, error: 'PACK_NOT_FOUND' });
    });

    it('refuses a stranger and a guest', async () => {
      const pack = ownPack();
      const { host, guests } = await roomOfThree();

      expect(await host.emitWithAck('room:addPack', { packId: pack.id, ownerToken: STRANGER })).toEqual({
        ok: false,
        error: 'PACK_NOT_FOUND',
      });
      expect(await host.emitWithAck('room:addPack', { packId: pack.id, ownerToken: '' })).toEqual({
        ok: false,
        error: 'PACK_NOT_FOUND',
      });
      expect(await guests[0]!.emitWithAck('room:addPack', { packId: pack.id, ownerToken: OWNER })).toEqual({
        ok: false,
        error: 'NOT_HOST',
      });
    });

    it('plays words: civilians share the word, the spy gets its category and types a guess', async () => {
      const words = ownPack('words');
      const { host, guests } = await roomOfThree();
      const everyone = [host, ...guests];

      const guestSees = stateWhere(guests[0]!, (room) => room.customWordSets.length > 0);
      expect(await host.emitWithAck('room:addPack', { packId: words.id, ownerToken: OWNER })).toEqual({ ok: true });
      const lobby = await guestSees;
      expect(lobby.customWordSets).toEqual([{ id: words.id, name: 'Дача', wordCount: 5 }]);
      expect(lobby.customSets).toEqual([]);
      expect(JSON.stringify(lobby)).not.toContain('Чердак');

      const update: Partial<RoomSettings> = { mode: 'words', wordSetIds: [words.id] };
      expect(await host.emitWithAck('room:updateSettings', update)).toEqual({ ok: true });
      const cards = Promise.all(everyone.map((c) => stateWhere(c, (room) => room.card !== null)));
      expect(await host.emitWithAck('game:start')).toEqual({ ok: true });
      const views = await cards;

      const spyIndex = views.findIndex((v) => v.card?.isSpy);
      const spyCard = views[spyIndex]!.card!;
      expect(spyCard).toEqual({ isSpy: true, mode: 'words', category: 'Дача', choices: null });
      const civilianCards = views.filter((_, i) => i !== spyIndex).map((v) => v.card!);
      const word = civilianCards[0]!.mode === 'words' && !civilianCards[0]!.isSpy ? civilianCards[0]!.word : '';
      expect(['Чердак', 'Подвал', 'Сарай', 'Гараж', 'Баня']).toContain(word);
      expect(civilianCards).toEqual([
        { isSpy: false, mode: 'words', word },
        { isSpy: false, mode: 'words', word },
      ]);
      expect(JSON.stringify(views[spyIndex])).not.toContain(word);

      // The spy types it in their own way: other case, extra spaces.
      const typed = `  ${word.toUpperCase()} `;
      const results = stateWhere(host, (room) => room.phase === 'results');
      expect(await everyone[spyIndex]!.emitWithAck('game:action', { type: 'guess', guess: typed })).toEqual({ ok: true });
      const { result } = await results;
      expect(result).toMatchObject({
        winner: 'spy',
        mode: 'words',
        location: word,
        outcome: { kind: 'spy-guessed', guess: word.toUpperCase() },
      });
    });
  });
});
