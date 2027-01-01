// Players at a table with a clock of their own: does what the core does (core/socket.ts), but the
// time goes only when told to, so 15 seconds in a test take none.
import { fileURLToPath } from 'node:url';
import { PLAIN_WARP, WHO_NO_PHOTO, packPoints, type Artwork, type Drawing, type WhoAction, type WhoErrorCode, type WhoRoomView, type WhoSettings, type Warp } from '@party/shared';
import { asHost, contextOf, leaveRoom, startGame, tellGame, viewOf, welcome } from '../../core/game.js';
import { createRoom, newPlayer, setConnected, type Room } from '../../core/rooms.js';
import { createMetrics } from '../../metrics.js';
import { seeded } from '../../random.js';
import { loadWhoContents } from './content.js';
import { whoGame } from './definition.js';
import { tripOf, type Trip, type WhoSlot } from './state.js';

export { seeded };

export const contents = loadWhoContents(fileURLToPath(new URL('../../../../content', import.meta.url)));
export const content = contents.ru;
export const who = whoGame(contents, { metrics: createMetrics() });

/** No special cards: every stop is three votes and two heroes. */
export const PLAIN = { jokes: false, whose: false, heroTruth: false, facts: false, remix: false, context: false, camera: false } as const satisfies Partial<WhoSettings>;

/** Players p1 (the host), p2, p3… called P1, P2, P3… */
/** A changed face, another one for every number up to 20. */
export const warpBy = (n: number): Warp => packPoints([{ x: (n + 1) / 25, y: 0.5 }]) + PLAIN_WARP.slice(4);

export class Table {
  room: Room<WhoSlot>;
  now = 1_000_000;
  private readonly random: () => number;

  constructor(players = 4, settings: Partial<WhoSettings> = {}, seed = 1) {
    this.random = seeded(seed);
    const [host, ...others] = Array.from({ length: players }, (_, i) => newPlayer(`p${i + 1}`, `P${i + 1}`, `token-${i + 1}`));
    this.room = createRoom('ABCD', host!, who.newSlot('ru'));
    this.room = { ...this.room, players: [host!] };
    this.greet(host!.id);
    for (const player of others) {
      this.room = { ...this.room, players: [...this.room.players, player] };
      this.greet(player.id);
    }
    if (Object.keys(settings).length > 0) this.change(settings);
  }

  get ids(): string[] {
    return this.room.players.map((p) => p.id);
  }
  get trip(): Trip {
    return tripOf(this.room.game)!;
  }
  private get ctx() {
    return contextOf(this.room, this.now, this.random);
  }

  private greet(playerId: string): void {
    this.room = welcome({ playerJoined: (slot: WhoSlot, id) => who.playerJoined!(slot, id, this.ctx) }, this.room, playerId, this.now);
  }

  private take(result: { ok: true; room: Room<WhoSlot> } | { ok: false; error: string }): string {
    if (!result.ok) return result.error;
    this.room = result.room;
    return 'ok';
  }

  change(patch: unknown, playerId = 'p1'): string {
    return this.take(asHost(this.room, playerId, () => who.changeSettings(this.room.game, patch, this.ctx)));
  }
  start(playerId = 'p1'): string {
    return this.take(startGame(who, this.room, playerId, this.now, this.random));
  }
  /** A move exactly as a phone sends it. */
  send(playerId: string, action: WhoAction | Record<string, unknown>): string {
    const move = who.parseMove(action as Record<string, unknown>);
    if (!move) return 'INVALID_ACTION' satisfies WhoErrorCode;
    const result = who.reduce(this.room.game, { type: 'player', playerId, move }, this.ctx);
    return this.take(result.ok ? { ok: true, room: { ...this.room, game: result.slot } } : result);
  }
  answer(playerId: string, answer: string | number | string[] | number[] | Drawing, step = this.trip.step.id, joker?: boolean): string {
    return this.send(playerId, { type: 'answer', step, answer, joker });
  }
  /** As the core does it when a photo has come (`addPhoto` in core/socket.ts). */
  photo(playerId: string, photoId: string): string {
    const result = who.photos!.take(this.room.game, playerId, photoId, this.ctx);
    return this.take(result.ok ? { ok: true, room: { ...this.room, game: result.slot } } : result);
  }
  /** The photos the core would keep now. */
  get photos(): readonly string[] {
    return who.photos!.needed(this.room.game);
  }
  /** A drawing by its id, as /api/drawings gives it; null: there is none to see. */
  drawing(id: string, playerId = 'p1'): Artwork | null {
    return (who.drawing!(this.room.game, id, playerId) ?? null) as Drawing | null;
  }
  next(playerId = 'p1', step = this.trip.step.id): string {
    return this.send(playerId, { type: 'next', step });
  }
  swap(playerId: string, step = this.trip.step.id): string {
    return this.send(playerId, { type: 'swap', step });
  }

  /** Lets the time go; the game is told of every deadline on the way, as the core does it. */
  wait(ms: number): void {
    const until = this.now + ms;
    for (let told = 0; ; told++) {
      const deadline = who.deadline(this.room.game, this.ctx);
      if (deadline === null || deadline > until) break;
      if (told > 100) throw new Error('the deadline does not move on');
      this.now = Math.max(this.now, deadline);
      this.room = tellGame(who, this.room, { type: 'timeout' }, this.now);
    }
    this.now = until;
  }

  drop(playerId: string): void {
    this.room = setConnected(this.room, playerId, false, this.now);
    this.room = tellGame(who, this.room, { type: 'playerOffline', playerId }, this.now);
  }
  comeBack(playerId: string): void {
    this.room = setConnected(this.room, playerId, true, this.now);
    this.room = tellGame(who, this.room, { type: 'playerReturned', playerId }, this.now);
  }
  leave(playerId: string): void {
    this.room = leaveRoom(who, this.room, playerId, this.now)!;
  }
  join(id: string): void {
    this.room = { ...this.room, players: [...this.room.players, newPlayer(id, id.toUpperCase(), `token-${id}`)] };
    this.greet(id);
  }

  view(playerId: string | null = 'p1'): WhoRoomView {
    return viewOf(who, this.room, playerId, this.now) as WhoRoomView;
  }

  /** Some right answer of this player to what is on the screens; null: they have nothing to answer. */
  someAnswer(playerId: string): string | number | string[] | number[] | Drawing | null {
    const card = this.view(playerId).game.trip!.card!;
    if (card.type === 'truthWorld' && card.topic) return card.topic.chooserId === playerId ? 0 : null;
    if (card.type === 'truthWorld') return card.entry ? [`lie of ${playerId}`] : card.options!.findIndex((_, i) => i !== card.own);
    if (card.type === 'whose') return card.entry ? [`fact of ${playerId}`] : card.candidates[0]!;
    if (card.type === 'mimic') return card.entry ? WHO_NO_PHOTO : card.canVote ? card.pictures!.find(({ authorId }) => authorId !== playerId)!.authorId : null;
    if (card.type === 'doodle') {
      if (card.stage === 'photo') return card.heroId === playerId ? WHO_NO_PHOTO : null;
      if (card.stage === 'drawing') return [[0, 1, packPoints([{ x: this.ids.indexOf(playerId) / 20, y: 0.5 }])]];
      return card.canVote ? card.drawings!.findIndex((_, i) => i !== card.own) : null;
    }
    if (card.type === 'warp') {
      if (card.stage === 'photo') return WHO_NO_PHOTO;
      if (card.stage === 'warping') return warpBy(this.ids.indexOf(playerId));
      return card.canVote ? card.faces!.find(({ authorId }) => authorId !== playerId)!.authorId : null;
    }
    if (card.type === 'passItOn') {
      if (card.stage === 'photo') return WHO_NO_PHOTO;
      if (card.stage === 'drawing') return [[0, 1, packPoints([{ x: this.ids.indexOf(playerId) / 20, y: 0.5 }])]];
      return card.canVote ? card.portraits!.findIndex((_, i) => i !== card.own) : null;
    }
    if (card.type === 'sync') return ['одно и то же'];
    if (card.type === 'twoTruths') {
      if (card.entry) return [`truth of ${playerId}`, `another truth of ${playerId}`, `lie of ${playerId}`];
      return card.turn!.authorId === playerId ? null : 0;
    }
    if (card.type === 'truthHero') {
      if (card.entry) return [`${card.heroId === playerId ? 'truth' : 'lie'} of ${playerId}`];
      return card.heroId === playerId ? null : card.options!.findIndex((_, i) => i !== card.own);
    }
    if (card.type === 'remix' && card.entry) return [`${playerId} любит тёплые булочки по утрам`];
    if (card.type === 'remix' && card.words) return [2, 0, 1];
    if (card.type === 'context') {
      if (card.entry) return [`${card.quote ? 'headline' : 'answer'} of ${playerId}`];
      return card.canVote ? card.pairs!.findIndex((_, i) => !card.own.includes(i)) : null;
    }
    if (card.type !== 'quip' && card.type !== 'remix') return card.type === 'vote' ? 'p1' : 0;
    if (card.type === 'quip' && card.entry) return card.entry.texts.map((_, i) => `joke of ${playerId}${i > 0 ? `, ${i + 1}` : ''}`);
    return card.battle!.canVote ? card.battle!.jokes.findIndex((_, i) => i !== card.battle!.own) : null;
  }
  /** `answer`: the same for everybody; jokes and lies are never the same. */
  answerAll(answer?: string | number): void {
    const { id } = this.trip.step;
    const isWritten = ['quip', 'remix', 'context', 'truthHero', 'truthWorld', 'twoTruths', 'aboutUs', 'whose', 'sync', 'mimic', 'doodle', 'warp', 'passItOn'].includes(this.trip.current!.card.type);
    for (const player of this.ids) {
      if (this.trip.step.id !== id) return;
      const own = isWritten || answer === undefined ? this.someAnswer(player) : answer;
      if (own !== null) this.answer(player, own);
    }
  }
  /** Goes on until `done`; everybody answers everything. */
  playUntil(done: (trip: Trip) => boolean): void {
    for (let i = 0; tripOf(this.room.game) && !done(this.trip); i++) {
      if (i > 500) throw new Error('never got there');
      if (this.trip.step.kind === 'choice') this.answerAll();
      else this.next();
    }
  }
  /** To the next card of the type, with nobody having answered yet. */
  toCard(type: 'vote' | 'hero' | 'quip' | 'remix' | 'context' | 'truthHero' | 'truthWorld' | 'twoTruths' | 'aboutUs' | 'whose' | 'sync' | 'mimic' | 'doodle' | 'warp' | 'passItOn'): void {
    this.playUntil((trip) => trip.step.kind === 'choice' && trip.current!.card.type === type);
  }
  /** To the end of the trip. */
  finish(): void {
    this.playUntil(() => false);
  }
}
