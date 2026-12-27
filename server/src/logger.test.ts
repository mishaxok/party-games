import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import type { RoomView, SpyClientToServerEvents, SpyServerToClientEvents } from '@party/shared';
import { createApp } from './app.js';
import { openDatabase } from './db/database.js';
import { createLogger, formatLine } from './logger.js';
import { testCatalog } from './games/spy/catalog.fixture.js';

type Client = Socket<SpyServerToClientEvents, SpyClientToServerEvents>;

/** A logger that keeps its JSON lines in memory. */
function capturedLogger() {
  const lines: string[] = [];
  const log = createLogger({ destination: { write: (line: string) => void lines.push(line) } });
  const entries = () => lines.map((line) => JSON.parse(line) as Record<string, unknown>);
  return { log, lines, entries };
}

describe('logger', () => {
  it('writes JSON lines with a level name and an ISO time', () => {
    const { log, entries } = capturedLogger();
    log.info({ room: 'ABCD' }, 'room created');
    expect(entries()).toEqual([
      { level: 'info', time: expect.stringMatching(/^\d{4}-\d\d-\d\dT/), room: 'ABCD', msg: 'room created' },
    ]);
  });

  it('hides names, tokens and texts even if some code passes them by mistake', () => {
    const { log, lines } = capturedLogger();
    log.info(
      { name: 'Алиса', sessionToken: 'secret-1', player: { name: 'Боб', token: 'secret-2' }, text: 'Где мы?' },
      'oops',
    );
    const line = lines.join('');
    for (const secret of ['Алиса', 'Боб', 'secret-1', 'secret-2', 'Где мы?']) expect(line).not.toContain(secret);
    expect(line).toContain('[hidden]');
  });

  it('formats a line for reading in development', () => {
    const line = JSON.stringify({ level: 'info', time: '2026-12-18T12:34:56.789Z', msg: 'room created', room: 'ABCD', players: 3 });
    expect(formatLine(line)).toMatch(/^\d\d:\d\d:56 INFO  room created  room=ABCD players=3\n$/);
    const error = JSON.stringify({ level: 'error', time: '2026-12-18T12:34:56.789Z', msg: 'failed', err: { stack: 'Error: x\n    at y' } });
    expect(formatLine(error)).toMatch(/^\d\d:\d\d:56 ERROR failed\nError: x\n {4}at y\n$/);
  });
});

describe('what a game writes to the log', () => {
  let app: ReturnType<typeof createApp> | undefined;
  const clients: Client[] = [];

  afterEach(async () => {
    clients.splice(0).forEach((c) => c.disconnect());
    await app?.io.close();
  });

  it('room and round events with codes and counts, and nothing a player typed or holds', async () => {
    const { log, lines, entries } = capturedLogger();
    app = createApp({ db: openDatabase(':memory:'), spyCatalog: testCatalog, log });
    await new Promise<void>((resolve) => app!.httpServer.listen(0, resolve));
    const url = `http://localhost:${(app.httpServer.address() as AddressInfo).port}/spy`;
    const newClient = () => {
      const client: Client = connect(url, { transports: ['websocket'], forceNew: true });
      clients.push(client);
      return client;
    };
    const stateWhere = (client: Client, matches: (room: RoomView) => boolean) =>
      new Promise<RoomView>((resolve) => {
        const listener = (room: RoomView) => {
          if (!matches(room)) return;
          client.off('room:state', listener);
          resolve(room);
        };
        client.on('room:state', listener);
      });

    // Everything a player types or holds: none of it may reach the log.
    const secrets: string[] = [];
    const names = ['Алиса-Тайна', 'Борис-Тайна', 'Вера-Тайна'];
    secrets.push(...names);

    const host = newClient();
    const created = await host.emitWithAck('room:create', { name: names[0]! });
    if (!created.ok) throw new Error(created.error);
    const code = created.room.code;
    secrets.push(created.sessionToken, created.playerId);
    const everyone = [host];
    for (const name of names.slice(1)) {
      const guest = newClient();
      const joined = await guest.emitWithAck('room:join', { code, name });
      if (!joined.ok) throw new Error(joined.error);
      secrets.push(joined.sessionToken, joined.playerId);
      everyone.push(guest);
    }

    // The host pins the room as a company: its name and the owner token are secrets too.
    const companyName = 'Тайная-компания';
    const pinned = await host.emitWithAck('room:pin', { name: companyName });
    if (!pinned.ok) throw new Error(pinned.error);
    secrets.push(companyName, pinned.ownerToken);

    // An online round: a question and an answer, then the spy guesses a location
    // (the texts, the guess and the location are secrets too).
    await host.emitWithAck('room:updateSettings', { online: true });
    const playing = everyone.map((c) => stateWhere(c, (room) => room.phase === 'playing'));
    await host.emitWithAck('game:start');
    const views = await Promise.all(playing);
    const playerIds = views[0]!.players.map((p) => p.id);
    const askerIndex = playerIds.indexOf(views[0]!.round!.askerId);
    const targetIndex = (askerIndex + 1) % 3;
    const question = 'Тайный-вопрос: что ты видишь вокруг?';
    const answer = 'Тайный-ответ: много людей';
    secrets.push(question, answer, 'Тайный-вопрос', 'Тайный-ответ');
    const answered = stateWhere(host, (room) => room.round?.feed[0]?.answer !== null && room.round?.feed.length === 1);
    expect(
      await everyone[askerIndex]!.emitWithAck('game:question', { targetId: playerIds[targetIndex]!, text: question }),
    ).toEqual({ ok: true });
    expect(await everyone[targetIndex]!.emitWithAck('game:answer', { text: answer })).toEqual({ ok: true });
    await answered;
    const spyIndex = views.findIndex((v) => v.card?.isSpy);
    const spyCard = views[spyIndex]!.card;
    const civilianCard = views[(spyIndex + 1) % 3]!.card;
    if (spyCard?.mode !== 'locations' || !spyCard.isSpy || civilianCard?.mode !== 'locations' || civilianCard.isSpy) {
      throw new Error('unexpected cards');
    }
    secrets.push(civilianCard.location, civilianCard.role);
    const guess = spyCard.choices!.find((l) => l !== civilianCard.location)!;
    secrets.push(guess);
    const results = stateWhere(host, (room) => room.phase === 'results');
    await everyone[spyIndex]!.emitWithAck('game:guess', { guess });
    await results;

    // Everybody leaves: the room closes.
    for (const client of everyone) client.emit('room:leave');
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(entries().map((e) => e.msg)).toEqual([
      'room created',
      'room pinned as a company',
      'round started',
      'round finished',
      'round saved',
      'room closed',
    ]);
    expect(entries()).toEqual([
      expect.objectContaining({ level: 'info', game: 'spy', room: code, company: false }),
      expect.objectContaining({ room: code }),
      expect.objectContaining({ room: code, round: 1, players: 3 }),
      expect.objectContaining({ room: code, round: 1, winner: 'civilians', outcome: 'spy-missed', turns: 1 }),
      expect.objectContaining({ room: code, roundId: 1 }), // the company's round went to the database
      expect.objectContaining({ room: code }),
    ]);
    const all = lines.join('');
    for (const secret of secrets) expect(all, `"${secret}" leaked into the log`).not.toContain(secret);
  });
});
