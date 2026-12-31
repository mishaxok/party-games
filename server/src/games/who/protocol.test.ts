// "Кто из нас?" over the wire: what a phone may send, and what it must never get.
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import { ROOMS_NAMESPACE, type WhoQuipCard, type WhoRoomView, type WhoVoteCard, type WhoWhoseCard } from '@party/shared';
import { createApp } from '../../app.js';
import { openDatabase } from '../../db/database.js';
import { createLogger } from '../../logger.js';
import { testCatalog } from '../spy/catalog.fixture.js';
import { contents } from './table.fixture.js';
import { playWriting, type WritingView } from './writing.fixture.js';

const NAMES = ['Ann', 'Bob', 'Carl', 'Dora'];

describe('the protocol of "Кто из нас?"', () => {
  let app: ReturnType<typeof createApp>;
  let url: string;
  let logs: string;
  let stopWriting = () => {};
  let db: ReturnType<typeof openDatabase>;
  const phones: Socket[] = [];
  /** The last state each phone got, and everything it ever got. */
  let states: WhoRoomView[];
  let traffic: string[];
  let ids: string[];

  beforeEach(async () => {
    [logs, states, traffic, ids] = ['', [], [], []];
    const log = createLogger({ level: 'debug', destination: { write: (line: string) => void (logs += line) } });
    db = openDatabase(':memory:');
    app = createApp({ db, spyCatalog: testCatalog, whoContents: contents, limits: { messages: 1e6 }, log });
    await new Promise<void>((resolve) => app.httpServer.listen(0, resolve));
    url = `http://localhost:${(app.httpServer.address() as AddressInfo).port}`;
  });
  afterEach(async () => {
    phones.splice(0).forEach((phone) => phone.disconnect());
    await app.io.close();
    stopWriting();
  });

  /** Everybody in one room; `settings` are the host's. */
  async function gather(settings: object = {}, names = NAMES) {
    let code: string | undefined;
    for (const [i, name] of names.entries()) {
      const phone = connect(url + ROOMS_NAMESPACE, { transports: ['websocket'], forceNew: true });
      phones.push(phone);
      traffic[i] = '';
      phone.onAny((...event) => (traffic[i] += JSON.stringify(event)));
      phone.on('room:state', (room: WhoRoomView) => (states[i] = room));
      const entered = await phone.emitWithAck(code ? 'room:join' : 'room:create', { name, code, game: 'who' });
      code = entered.room.code;
      ids[i] = entered.playerId;
    }
    expect(await phones[0]!.emitWithAck('room:updateSettings', settings)).toEqual({ ok: true });
    return code!;
  }
  const send = (i: number, move: object) => phones[i]!.emitWithAck('game:action', move);
  const trip = (i = 0) => states[i]!.game.trip!;
  /** Until every phone has the same step on. */
  const stepIs = (kind: string) => expect.poll(() => states.map((room) => room.game.trip?.step.kind)).toEqual(phones.map(() => kind));

  async function onFirstCard(settings: object = {}) {
    await gather({ length: 'short', ...settings });
    expect(await phones[0]!.emitWithAck('game:start')).toEqual({ ok: true });
    await stepIs('intro');
    expect(await send(0, { type: 'next', step: trip().step.id })).toEqual({ ok: true });
    await stepIs('choice');
  }

  it('sends no answer of others before the reveal, and all of them on it', async () => {
    await onFirstCard();
    const { step } = trip();
    traffic.fill('');
    expect(await send(1, { type: 'answer', step: step.id, answer: ids[2], joker: true })).toEqual({ ok: true });
    await expect.poll(() => trip(3).card!.answered.count).toBe(1);
    // The same bytes for two who have not answered: nothing in them says who has.
    expect(traffic[3]).toBe(traffic[2]);
    expect((trip(3).card as WhoVoteCard).votes).toBeNull();
    expect((trip(1).card as WhoVoteCard).mine).toBe(ids[2]);

    for (const i of [0, 2, 3]) await send(i, { type: 'answer', step: step.id, answer: ids[0] });
    await stepIs('reveal');
    expect((trip(3).card as WhoVoteCard).votes).toEqual({ [ids[0]!]: ids[0], [ids[1]!]: ids[2], [ids[2]!]: ids[0], [ids[3]!]: ids[0] });
  });

  it('anonymous votes: no phone ever gets who voted how, its own points only in the table', async () => {
    await onFirstCard({ anonymous: true });
    traffic.fill('');
    for (const i of [0, 1, 2, 3]) await send(i, { type: 'answer', step: trip().step.id, answer: ids[i === 3 ? 0 : 2], joker: i === 1 });
    await stepIs('reveal');
    expect((trip().card as WhoVoteCard).counts).toEqual({ [ids[2]!]: 3, [ids[0]!]: 1 });
    expect(app.metrics.render({ rooms: 0, playersOnline: 0, roundsInProgress: 0 })).toContain('party_cards_played_total{type="vote"} 1');
    for (const seen of traffic) {
      expect(seen).toContain('"votes":null');
      expect(seen).not.toMatch(/"votes":\{|"points":[^n]|"jokers":[^n]|"scores"|stopScores|jokersUsed/);
    }
  });

  it('writes the results to the logs without the table', async () => {
    await onFirstCard();
    for (const i of [2, 3]) phones[i]!.emit('room:leave');
    await expect.poll(() => states[0]!.phase).toBe('results');
    expect(states[0]!.game.results!.table.map((row) => row.name).sort()).toEqual(['Ann', 'Bob']);
    expect(logs).toContain('trip finished');
    const numbers = app.metrics.render({ rooms: 0, playersOnline: 0, roundsInProgress: 0 });
    expect(numbers).toContain('party_trips_started_total{length="short"} 1');
    expect(numbers).toContain('party_trips_finished_total{length="short",end="early"} 1');
    expect(numbers).toContain('party_cards_played_total{type="vote"} 0'); // nobody has answered it
    for (const secret of [...NAMES, ...ids]) expect(logs).not.toContain(secret);
  });

  it('tells nobody who asked for another question or who has not confirmed 18+', async () => {
    await gather({ length: 'short', level: 2 });
    traffic.fill('');
    await send(1, { type: 'confirmAdult' });
    await expect.poll(() => states[3]!.game.adults?.confirmed).toBe(1);
    expect(traffic[3]).toBe(traffic[2]);
    expect(await phones[0]!.emitWithAck('game:start')).toEqual({ ok: false, error: 'NOT_ALL_ADULTS' });
    for (const i of [0, 2, 3]) await send(i, { type: 'confirmAdult' });
    expect(await phones[0]!.emitWithAck('game:start')).toEqual({ ok: true });
    await stepIs('intro');
    await send(0, { type: 'next', step: trip().step.id });
    await stepIs('choice');
    traffic.fill('');
    expect(await send(1, { type: 'swap', step: trip().step.id })).toEqual({ ok: true });
    await expect.poll(() => trip(3).card!.swapped).toBe(true);
    expect(traffic[3]).toBe(traffic[2]);
  });

  it('sends no plan: the cards ahead and what is kept on the server', async () => {
    await onFirstCard();
    for (const seen of traffic) {
      expect(seen).not.toMatch(/"plan"|seenCards|tallies|thinkingMs|answering|"said"|seenStops|heroCounts|lastHero|sessionToken/);
      const shown = contents.ru.stops.flatMap((stop) => stop.cards).filter((card) => 'text' in card && !card.text.includes('{') && seen.includes(card.text));
      expect(shown.length).toBeLessThanOrEqual(1);
    }
  });

  it('telepathy: the other hears that you have written, not what; the logs never', async () => {
    await gather({ program: 'sync' }, NAMES.slice(0, 2));
    expect(await phones[0]!.emitWithAck('game:start')).toEqual({ ok: true });
    await stepIs('intro');
    while (trip().card?.type !== 'sync') {
      const { step, card } = trip();
      if (step.kind !== 'choice') await send(0, { type: 'next', step: step.id });
      else for (const i of [0, 1]) await send(i, { type: 'answer', step: step.id, answer: card!.type === 'vote' ? ids[0] : 0 });
      await expect.poll(() => states.every((room) => room.game.trip!.step.id !== step.id && room.game.trip!.step.id === trip().step.id)).toBe(true);
    }
    const { id } = trip().step;
    traffic.fill('');
    await send(0, { type: 'draft', step: id, texts: ['секретное'] });
    await send(0, { type: 'answer', step: id, answer: ['секретное слово'] });
    await expect.poll(() => trip(1).card!.answered.count).toBe(1);
    expect(traffic[1]).not.toContain('секретное');
    await send(1, { type: 'answer', step: id, answer: ['другое'] });
    await stepIs('reveal');
    expect(trip(1).card).toMatchObject({ isMatch: false, outcome: { answers: { [ids[0]!]: 'секретное слово', [ids[1]!]: 'другое' }, same: [] } });
    for (const i of [0, 1]) expect(await send(i, { type: 'same', step: id })).toEqual({ ok: false, error: 'STEP_OVER' });
    for (const i of [0, 1]) expect(await send(i, { type: 'same', step: trip().step.id })).toEqual({ ok: true });
    await expect.poll(() => trip(1).card!.isMatch).toBe(true);
    for (const secret of ['секретное', 'другое', ...NAMES.slice(0, 2), ...ids]) expect(logs).not.toContain(secret);
  });

  it('jokes: nobody gets one before the battles, or its author before the votes are over; the logs never', async () => {
    await onFirstCard({ whose: false });
    const quip = (i: number) => trip(i).card as WhoQuipCard;
    /** Everybody has the step on that Ann's phone has not had before. */
    const turned = async (old: string) => {
      await expect.poll(() => states.every((room) => room.game.trip!.step.id !== old && room.game.trip!.step.id === trip().step.id)).toBe(true);
    };
    while (trip().card?.type !== 'quip') {
      const { step, card } = trip();
      if (step.kind !== 'choice') await send(0, { type: 'next', step: step.id });
      else for (const i of [0, 1, 2, 3]) await send(i, { type: 'answer', step: step.id, answer: card!.type === 'vote' ? ids[0] : 0 });
      await turned(step.id);
    }
    const writing = trip().step.id;
    traffic.fill('');
    for (const i of [0, 1, 2]) await send(i, { type: 'answer', step: writing, answer: [`шутка${i}`] });
    await expect.poll(() => trip(3).card!.answered.count).toBe(3);
    expect(traffic[3]).not.toMatch(/шутка|authors/);
    for (const i of [0, 1, 2]) expect(traffic[i]!.replaceAll(`шутка${i}`, '')).not.toMatch(/шутка/);

    await send(3, { type: 'answer', step: writing, answer: ['шутка3'] });
    await turned(writing);
    const voting = trip().step.id;
    const voters = [0, 1, 2, 3].filter((i) => quip(i).battle!.canVote);
    expect(voters).toHaveLength(2);
    expect(await send(voters[0]!, { type: 'answer', step: voting, answer: 0 })).toEqual({ ok: true });
    await expect.poll(() => trip(voters[1]!).card!.answered.count).toBe(1);
    // Ids are everywhere (the names, the players), so look at the card itself.
    for (const i of [0, 1, 2, 3]) {
      expect(quip(i).battle!.outcome).toBeNull();
      for (const id of ids) expect(JSON.stringify(quip(i))).not.toContain(id);
    }
    expect(quip(voters[1]!).battle!.counts).toBeNull();
    await send(voters[1]!, { type: 'answer', step: voting, answer: 0 });
    await turned(voting);
    expect(quip(0).battle!.outcome!.authors).toHaveLength(2);
    expect(logs).not.toContain('шутка');
  });

  it('facts: nobody gets one before its turn, or its author before the reveal; the logs never', async () => {
    await onFirstCard();
    const turned = async (old: string) => {
      await expect.poll(() => states.every((room) => room.game.trip!.step.id !== old && room.game.trip!.step.id === trip().step.id)).toBe(true);
    };
    while (trip().card?.type !== 'whose') {
      const { step, card } = trip();
      if (step.kind !== 'choice') await send(0, { type: 'next', step: step.id });
      else for (const i of [0, 1, 2, 3]) await send(i, { type: 'answer', step: step.id, answer: card!.type === 'vote' ? ids[0] : 0 });
      await turned(step.id);
    }
    const whose = (i: number) => trip(i).card as WhoWhoseCard;
    const writing = trip().step.id;
    traffic.fill('');
    for (const i of [0, 1, 2]) await send(i, { type: 'answer', step: writing, answer: [`секрет${i}`] });
    await expect.poll(() => trip(3).card!.answered.count).toBe(3);
    expect(traffic[3]).not.toContain('секрет');
    await send(3, { type: 'answer', step: writing, answer: ['секрет3'] });
    await turned(writing);
    const author = Number(whose(0).turn!.fact.slice(-1));
    expect(await send(author, { type: 'answer', step: trip().step.id, answer: ids[(author + 1) % 4] })).toEqual({ ok: true });
    for (const i of [0, 1, 2, 3].filter((one) => one !== author)) {
      await expect.poll(() => whose(i).answered.count).toBe(1);
      expect(whose(i)).toMatchObject({ turn: { isMine: false }, outcome: null, mine: null });
      expect(traffic[i]).not.toMatch(/authorId|"isMine":true/);
    }
    expect(logs).not.toContain('секрет');
  });

  it('refuses broken moves and stays alive', async () => {
    await onFirstCard();
    const step = trip().step.id;
    for (const move of [null, 1, 'next', [], {}, { type: 'answer' }, { type: 'next' }, { type: 'next', step: {} }, { type: 'constructor' }, { type: 'vote', step }]) {
      expect((await send(0, move as object)).ok, JSON.stringify(move)).toBe(false);
    }
    expect(await send(0, { type: 'answer', step, answer: 'x'.repeat(5000) })).toEqual({ ok: false, error: 'INVALID_ANSWER' });
    expect(await send(0, { type: 'answer', step, answer: ids[1] })).toEqual({ ok: true });
  });

  it('a company comes back to its settings, but everybody says "I am 18" again', async () => {
    const code = await gather();
    expect((await phones[0]!.emitWithAck('room:pin', { name: 'Friends' })).ok).toBe(true);
    await phones[0]!.emitWithAck('room:updateSettings', { pace: 'fast', level: 2 });
    for (const phone of phones) await phone.emitWithAck('game:action', { type: 'confirmAdult' });
    await expect.poll(() => states[0]!.game.adults).toMatchObject({ confirmed: NAMES.length });
    phones.forEach((phone) => phone.emit('room:leave'));
    await expect.poll(() => app.rooms.rooms()).toBe(0);
    const { room } = await phones[1]!.emitWithAck('room:join', { code, name: NAMES[1] });
    expect(room).toMatchObject({ code, company: { name: 'Friends' }, game: { id: 'who', settings: { pace: 'fast', level: 2 }, adults: { confirmed: 0 } } });
  });

  it('writes no names, questions or answers to the logs', async () => {
    await onFirstCard();
    await send(1, { type: 'answer', step: trip().step.id, answer: ids[2] });
    expect(logs).toContain('trip started');
    for (const secret of [...NAMES, trip().card!.text, ids[2]!]) expect(logs).not.toContain(secret);
  });

  describe('texts of the players', () => {
    beforeEach(() => void (stopWriting = playWriting()));
    const own = (i: number) => trip(i).card as unknown as WritingView;

    it('a draft reaches no other phone, not even as news without the text', async () => {
      await onFirstCard();
      const step = trip().step.id;
      traffic.fill('');
      expect(await send(1, { type: 'draft', step, texts: ['тайна', ''] })).toEqual({ ok: true });
      expect(await send(1, { type: 'draft', step, texts: ['тайна', 'секрет'] })).toEqual({ ok: true });
      // A round trip of every phone: whatever was sent before it has come.
      for (const phone of phones) await phone.emitWithAck('clock:sync');
      expect(traffic).toEqual(['', '', '', '']);

      expect(await send(1, { type: 'answer', step, answer: ['тайна', 'секрет'] })).toEqual({ ok: true });
      await expect.poll(() => trip(3).card!.answered.count).toBe(1);
      expect(traffic[3]).toBe(traffic[2]);
      // Changing it: the others have to know that they wait again.
      await send(1, { type: 'draft', step, texts: ['тайна', ''] });
      await expect.poll(() => trip(3).card!.answered.count).toBe(0);
      expect(own(1).entry).toMatchObject({ texts: ['тайна', ''], ready: false });
      for (const i of [0, 2, 3]) expect(traffic[i]).not.toMatch(/тайна|секрет/);

      await send(1, { type: 'answer', step, answer: ['тайна', 'секрет'] });
      for (const i of [0, 2, 3]) await send(i, { type: 'answer', step, answer: ['а', 'б'] });
      await stepIs('reveal');
      expect(own(3).texts![ids[1]!]).toEqual(['тайна', 'секрет']);
    });

    it('are never in the logs, the metrics or the database', async () => {
      await onFirstCard();
      const step = trip().step.id;
      await send(1, { type: 'draft', step, texts: ['черновая тайна', ''] });
      await send(1, { type: 'draft', step, texts: ['тайна'.repeat(20), ''] }); // refused
      for (const i of [0, 1, 2, 3]) await send(i, { type: 'answer', step, answer: ['тайна', 'секрет'] });
      await stepIs('reveal');
      for (const i of [2, 3]) phones[i]!.emit('room:leave');
      await expect.poll(() => states[0]!.phase).toBe('results');
      const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[];
      expect(tables.length).toBeGreaterThan(3);
      const rows = JSON.stringify(tables.map(({ name }) => db.prepare(`SELECT * FROM "${name}"`).all()));
      expect(logs).toContain('trip finished');
      for (const place of [logs, rows, app.metrics.render({ rooms: 1, playersOnline: 2, roundsInProgress: 0 })]) {
        expect(place).not.toMatch(/тайна|секрет/);
      }
      // The results don't have them either.
      expect(JSON.stringify(states[0])).not.toMatch(/тайна|секрет/);
    });
  });
});
