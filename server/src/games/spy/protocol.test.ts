// The wire itself: what a phone may send, and what it gets (without the helper that unpacks it).
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import { ROOMS_NAMESPACE, type SpyRoomView } from '@party/shared';
import { createApp } from '../../app.js';
import { openDatabase } from '../../db/database.js';
import { testCatalog } from './catalog.fixture.js';

describe('the protocol of "Spy"', () => {
  let app: ReturnType<typeof createApp>;
  let url: string;
  const phones: Socket[] = [];

  beforeEach(async () => {
    app = createApp({ db: openDatabase(':memory:'), spyCatalog: testCatalog, limits: { messages: 1e6 } });
    await new Promise<void>((resolve) => app.httpServer.listen(0, resolve));
    url = `http://localhost:${(app.httpServer.address() as AddressInfo).port}`;
  });
  afterEach(async () => {
    phones.splice(0).forEach((phone) => phone.disconnect());
    await app.io.close();
  });

  function plug(namespace: string = ROOMS_NAMESPACE): Socket {
    const phone = connect(url + namespace, { transports: ['websocket'], forceNew: true });
    phones.push(phone);
    return phone;
  }

  /** Three phones with a round on, and the last state each of them got. */
  async function playing() {
    const states: SpyRoomView[] = [];
    let code: string | undefined;
    for (const [i, name] of ['Ann', 'Bob', 'Carl'].entries()) {
      const phone = plug();
      phone.on('room:state', (room: SpyRoomView) => (states[i] = room));
      const entered = await phone.emitWithAck(code ? 'room:join' : 'room:create', { name, code, game: 'spy' });
      code = entered.room.code;
    }
    expect(await phones[0]!.emitWithAck('game:start')).toEqual({ ok: true });
    await expect.poll(() => states.filter((room) => room.phase === 'playing').length).toBe(3);
    return states;
  }

  it('sends the common part, and the game with its id apart from it', async () => {
    const [room] = await playing();
    expect(Object.keys(room!).sort()).toEqual(['code', 'company', 'game', 'phase', 'players']);
    expect(room!.game).toMatchObject({ id: 'spy', roundNumber: 1, result: null });
  });

  it('sends nobody the secrets of others', async () => {
    const states = await playing();
    const spies = states.filter((room) => room.game.card!.isSpy);
    expect(spies).toHaveLength(1);
    for (const room of states) {
      const { card, ...rest } = room.game;
      expect(JSON.stringify({ ...room, game: rest })).not.toMatch(/isSpy|spyId|spyName|"role"|"location"|sessionToken|token/);
      if (!card!.isSpy) expect(card).not.toHaveProperty('choices');
      else expect(card).not.toHaveProperty('location');
    }
  });

  it('survives hundreds of broken moves: an error for each, the round goes on', async () => {
    const states = await playing();
    const before = JSON.stringify(states);
    const values: unknown[] = [undefined, null, 0, -1, true, '', 'x', 'я'.repeat(500), [], [[]], {}, { id: 1 }, '__proto__'];
    const types = ['ask', 'asked', 'unask', 'question', 'answer', 'vote', 'guess', 'castle', 'toString', ...values];
    let sent = 0;
    for (const type of types) {
      for (const value of values) {
        // Withdrawing a vote is a real move.
        if (type === 'vote' && value === null) continue;
        const action = { type, targetId: value, suspectId: value, text: value, guess: value, extra: value };
        for (const phone of phones) {
          const answer = await phone.emitWithAck('game:action', action);
          expect(answer).toEqual({ ok: false, error: expect.stringMatching(/^[A-Z_]+$/) });
          if (!['ask', 'asked', 'unask', 'question', 'answer', 'vote', 'guess'].includes(type as string)) expect(answer.error).toBe('INVALID_ACTION');
          sent++;
        }
      }
    }
    expect(sent).toBeGreaterThan(700);
    expect(app.rooms.roundsInProgress()).toBe(1);
    expect(JSON.stringify(states)).toBe(before);
  });

  it('a page opened before the update cannot connect: its namespace is gone, nothing else happens', async () => {
    const old = plug('/spy');
    const error = await new Promise<Error>((resolve) => old.once('connect_error', resolve));
    expect(error.message).toBe('Invalid namespace');
    expect(app.rooms.rooms()).toBe(0);
  });
});
