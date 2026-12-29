import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import type { RoomView } from '@party/shared';
import { createApp } from '../app.js';
import { openDatabase, type Database } from '../db/database.js';
import { testCatalog } from '../games/spy/catalog.fixture.js';
import { connectPhone, type SpyPhone } from '../games/spy/phone.fixture.js';

type Client = SpyPhone;
const TABLES = ['company_players', 'rounds', 'round_packs', 'round_players', 'votes', 'turns'];

describe('rounds of companies go to the database', () => {
  let app: ReturnType<typeof createApp>;
  let db: Database;
  const clients: Client[] = [];

  afterEach(async () => {
    clients.splice(0).forEach((c) => c.disconnect());
    await app.io.close();
  });

  async function start() {
    db = openDatabase(':memory:');
    app = createApp({ db, spyCatalog: testCatalog });
    await new Promise<void>((resolve) => app.httpServer.listen(0, resolve));
  }

  function newClient(): Client {
    const url = `http://localhost:${(app.httpServer.address() as AddressInfo).port}`;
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

  /** Three players in a room (pinned as a company if asked), a round started; everyone's view. */
  async function roundOn({ pin, online = false }: { pin: boolean; online?: boolean }) {
    const phones = [newClient(), newClient(), newClient()];
    const created = await phones[0]!.emitWithAck('room:create', { name: 'Миша', game: 'spy' });
    if (!created.ok) throw new Error(created.error);
    for (const [i, name] of ['Аня', 'Олег'].entries()) {
      const joined = await phones[i + 1]!.emitWithAck('room:join', { code: created.room.code, name });
      if (!joined.ok) throw new Error(joined.error);
    }
    if (pin) expect((await phones[0]!.emitWithAck('room:pin', { name: 'Пятничные' })).ok).toBe(true);
    if (online) await phones[0]!.emitWithAck('room:updateSettings', { online: true });
    const playing = phones.map((c) => stateWhere(c, (r) => r.phase === 'playing'));
    expect(await phones[0]!.emitWithAck('game:start')).toEqual({ ok: true });
    const views = await Promise.all(playing);
    const spy = views.findIndex((v) => v.card?.isSpy);
    return { phones, views, spy, ids: views[0]!.players.map((p) => p.id) };
  }

  const counts = () => TABLES.map((t) => (db.prepare(`SELECT count(*) AS n FROM ${t}`).get() as { n: number }).n);

  it('an online round of a company: written whole, and no question or answer anywhere', async () => {
    await start();
    const { phones, views, spy, ids } = await roundOn({ pin: true, online: true });

    // One question and its answer: the turn is written, the texts are not.
    const asker = ids.indexOf(views[0]!.round!.askerId);
    const target = (asker + 1) % 3;
    const question = 'Секретный вопрос про вокзал?';
    const answer = 'Секретный ответ про поезда';
    const answered = stateWhere(phones[0]!, (r) => r.round?.feed[0]?.answer != null);
    expect(await phones[asker]!.emitWithAck('game:action', { type: 'question', targetId: ids[target]!, text: question })).toEqual({ ok: true });
    expect(await phones[target]!.emitWithAck('game:action', { type: 'answer', text: answer })).toEqual({ ok: true });
    await answered;

    // The spy guesses wrong: the round is over.
    const card = views[spy]!.card;
    if (!card?.isSpy || !card.choices) throw new Error('no list for the spy');
    const location = views[(spy + 1) % 3]!.card;
    if (!location || location.isSpy || location.mode !== 'locations') throw new Error('no location');
    const wrong = card.choices.find((c) => c !== location.location)!;
    const results = stateWhere(phones[0]!, (r) => r.phase === 'results');
    await phones[spy]!.emitWithAck('game:action', { type: 'guess', guess: wrong });
    await results;

    // 3 players, 1 round, its 3 packs (all test location sets are on by default), 3 in it, no votes, 1 turn.
    expect(counts()).toEqual([3, 1, 3, 3, 0, 1]);
    expect(db.prepare('SELECT item, online, outcome, spy_guess FROM rounds').get()).toEqual({
      item: location.location,
      online: 1,
      outcome: 'spy-missed',
      spy_guess: wrong,
    });
    const everything = JSON.stringify(TABLES.map((t) => db.prepare(`SELECT * FROM ${t}`).all()));
    for (const secret of [question, answer, 'Секретный']) expect(everything).not.toContain(secret);
  });

  it('the spy leaves during the last chance: the round is written all the same', async () => {
    await start();
    const { phones, spy, ids } = await roundOn({ pin: true });
    const others = phones.filter((_, i) => i !== spy);
    const results = stateWhere(others[0]!, (r) => r.phase === 'results');
    for (const phone of others) {
      expect(await phone.emitWithAck('game:action', { type: 'vote', suspectId: ids[spy]! })).toEqual({ ok: true });
    }
    phones[spy]!.emit('room:leave');
    await results;
    // 3 players, 1 round, 3 packs, all 3 in it, 2 votes, no turns.
    expect(counts()).toEqual([3, 1, 3, 3, 2, 0]);
    expect(db.prepare('SELECT winner, outcome, spy_guess FROM rounds').get()).toEqual({
      winner: 'civilians',
      outcome: 'spy-caught',
      spy_guess: null,
    });
  });

  it('nothing from an ordinary room', async () => {
    await start();
    const { phones } = await roundOn({ pin: false });
    const results = stateWhere(phones[0]!, (r) => r.phase === 'results');
    await phones[0]!.emitWithAck('game:action', { type: 'end' }); // the host ends it: the spy wins
    await results;
    expect(counts()).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it('nothing from an aborted round: the spy left', async () => {
    await start();
    const { phones, spy } = await roundOn({ pin: true });
    const host = spy === 0 ? phones[1]! : phones[0]!;
    const lobby = stateWhere(host, (r) => r.phase === 'lobby');
    phones[spy]!.emit('room:leave');
    await lobby;
    expect(counts()).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it('every finished round of a company, one after another', async () => {
    await start();
    const { phones } = await roundOn({ pin: true });
    for (let round = 1; round <= 2; round++) {
      const results = stateWhere(phones[0]!, (r) => r.phase === 'results');
      await phones[0]!.emitWithAck('game:action', { type: 'end' });
      await results;
      if (round === 1) {
        const playing = stateWhere(phones[0]!, (r) => r.phase === 'playing');
        expect(await phones[0]!.emitWithAck('game:start')).toEqual({ ok: true });
        await playing;
      }
    }
    expect(db.prepare('SELECT outcome, winner FROM rounds').all()).toEqual([
      { outcome: 'no-decision', winner: 'spy' },
      { outcome: 'no-decision', winner: 'spy' },
    ]);
    expect(counts()[0]).toBe(3); // the same three players both times
  });
});
