// What a game is for the core, and everything the core does with it. The core knows who is in the
// room and who is the host; the rules are the game's (games/<id>/definition.ts). Pure, like rooms.ts.
import type {
  Drawing,
  GameInfo,
  Pack,
  PackLang,
  RoomActionErrorCode,
  RoomPhase,
  SettingsErrorCode,
} from '@party/shared';
import type { Logger } from '../logger.js';
import { commonView, removePlayer, type AnyGameSlot, type Entry, type Room } from './rooms.js';

/** The people of the room as the rules see them: no tokens. */
export interface GamePlayer {
  id: string;
  name: string;
  lang: PackLang;
  /** Since when their phone is offline (server time, ms); null: it is here. */
  offlineSince: number | null;
}

/** What a game may know besides its own slot. Time and chance come from here, so tests can fix them. */
export interface GameContext {
  /** In join order. */
  players: readonly GamePlayer[];
  hostId: string;
  /** Server time, ms. */
  now: number;
  random: () => number;
}

export type GameAction<Move> =
  /** The time given by `deadline` is over. */
  | { type: 'timeout' }
  /** `playerLeft`: `ctx.players` is without them already. */
  | { type: 'playerOffline' | 'playerReturned' | 'playerLeft'; playerId: string }
  /** What a player did. The fields of a move are as the phone sent them: anything. */
  | { type: 'player'; playerId: string; move: Move };

/** Who looks: a player, or a spectator (null), who gets only what everybody may see. */
export interface Viewer {
  playerId: string | null;
  lang: PackLang;
}

/** `quiet`: nobody else has anything new to see, so the room isn't sent to the phones. */
export type SlotResult<Slot, E extends string> = { ok: true; slot: Slot; quiet?: boolean } | { ok: false; error: E };

/** The server's part of a game. Every function is pure: a new slot instead of a changed one. */
export interface GameDefinition<
  Slot extends AnyGameSlot,
  Move,
  MoveError extends string,
  Catalog extends object,
  LobbyView extends object,
  View extends object,
> {
  info: GameInfo;
  /** The game in a room that has just opened. `lang`: what its host reads. */
  newSlot(lang: PackLang): Slot;
  /**
   * The game in a company's room: its saved settings, the packs of the owner and what `toKeep` gave.
   * What was saved is not trusted; null: nothing, then it is as new for a host who reads `lang`.
   */
  restoreSlot(saved: unknown, ownerPacks: readonly Pack[], kept: unknown, lang: PackLang): Slot;
  /** What of its memory a company's room should have when it opens again: plain JSON, no texts of players. */
  toKeep?(memory: Slot['memory']): object;
  /** The host changes the settings; `patch` may be anything. */
  changeSettings(slot: Slot, patch: unknown, ctx: GameContext): SlotResult<Slot, SettingsErrorCode>;
  /** The host brings one of their own packs. Not every game has packs. */
  addPack?(slot: Slot, pack: Pack, ctx: GameContext): SlotResult<Slot, SettingsErrorCode>;
  /** The built-in content to choose from, sent once on entering. */
  catalog(lang: PackLang): Catalog;
  /** The game may have reasons of its own to refuse. */
  canStart(slot: Slot, ctx: GameContext): { ok: true } | { ok: false; error: RoomActionErrorCode | MoveError };
  /** Only after `canStart` agreed. */
  start(slot: Slot, ctx: GameContext): Slot;
  /** Somebody new is in the room, the first one too: never in the middle of a game. They are in `ctx.players` already. */
  playerJoined?(slot: Slot, playerId: string, ctx: GameContext): Slot;
  /** What the phone sent as a move (anything with a `type`, maybe); null: this game has no such move. */
  parseMove(data: Record<string, unknown>): Move | null;
  /** `state: null` in the answer: the game is over without results, back to the lobby. */
  reduce(slot: Slot, action: GameAction<Move>, ctx: GameContext): SlotResult<Slot, MoveError>;
  /**
   * Photos the players take, by their ids; the pictures are kept by the core (photos/store.ts). Not every game has them.
   */
  photos?: {
    /** A player has taken a photo. Refused: the game does not wait for one, and it is thrown away. */
    take(slot: Slot, playerId: string, photoId: string, ctx: GameContext): SlotResult<Slot, MoveError>;
    /** Those still needed: the core deletes the others after every change. An id goes only to players who may see the photo. */
    needed(slot: Slot): readonly string[];
  };
  /**
   * A drawing of the players, by the id the view has told: a room full of them is too much for every
   * message. Any player of the room may ask for any id: null if this one may not see it now.
   */
  drawing?(slot: Slot, id: string, playerId: string): Drawing | null;
  /**
   * When to send `timeout` (server time, ms), or null: never. A moment fixed by the state, not
   * counted from `ctx.now`: for one deadline the core sends one `timeout`.
   */
  deadline(slot: Slot, ctx: GameContext): number | null;
  phase(state: NonNullable<Slot['state']>): Exclude<RoomPhase, 'lobby'>;
  /** What is seen in every phase: the settings, the packs. */
  lobbyView(slot: Slot, viewer: Viewer, ctx: GameContext): LobbyView;
  /** The game being played or its results, as the viewer may see them: no secrets of others. */
  view(slot: Slot, viewer: Viewer, ctx: GameContext): View;
  /**
   * While it is played, do the places of offline players stay until the end? Without it, a place
   * is free after RECONNECT_GRACE_MS. A room where everybody is gone that long closes anyway.
   */
  keepsPlaces?(slot: Slot): boolean;
  /** After every change of the room: statistics, logs, metrics. The only function that isn't pure. */
  onChange?(before: Moment<Slot>, after: Moment<Slot>, services: { log: Logger; now: number }): void;
}

/** The room at one moment, for `onChange`: no tokens. */
export interface Moment<Slot> {
  code: string;
  /** Set if the room is a company's. */
  company: { name: string } | null;
  players: readonly Pick<GamePlayer, 'id' | 'name'>[];
  game: Slot;
}

/** A game among others: the core never looks inside its slot. */
export type AnyGame = GameDefinition<any, any, string, object, object, object>;

type RoomChange<Slot extends AnyGameSlot, E extends string> = { ok: true; room: Room<Slot>; quiet?: boolean } | { ok: false; error: E };

function withoutTokens(room: Room): GamePlayer[] {
  return room.players.map(({ id, name, lang, offlineSince }) => ({ id, name, lang, offlineSince }));
}

export function contextOf(room: Room, now: number, random: () => number = Math.random): GameContext {
  return { players: withoutTokens(room), hostId: room.hostId, now, random };
}

export function phaseOf<Slot extends AnyGameSlot>(
  game: { phase(state: NonNullable<Slot['state']>): RoomPhase },
  room: Room<Slot>,
): RoomPhase {
  const state = room.game.state as Slot['state'];
  return state ? game.phase(state) : 'lobby';
}

/** Nobody joins in the middle of a game: they would have no cards. */
export function entryOf<Slot extends AnyGameSlot>(
  game: { info: GameInfo; phase(state: NonNullable<Slot['state']>): RoomPhase },
  room: Room<Slot>,
): Entry {
  return { closed: phaseOf(game, room) === 'playing', maxPlayers: game.info.maxPlayers };
}

/** Puts what the game answered back into the room. */
export function withSlot<Slot extends AnyGameSlot, E extends string>(
  room: Room<Slot>,
  result: SlotResult<Slot, E>,
): RoomChange<Slot, E> {
  if (!result.ok) return result;
  return { ok: true, room: { ...room, game: result.slot }, ...(result.quiet && { quiet: true }) };
}

/** Settings, packs and the start are the host's in every game. */
export function asHost<Slot extends AnyGameSlot, E extends string>(
  room: Room<Slot>,
  playerId: string,
  change: () => SlotResult<Slot, E>,
): RoomChange<Slot, E | 'NOT_HOST'> {
  if (room.hostId !== playerId) return { ok: false, error: 'NOT_HOST' };
  return withSlot(room, change());
}

type Startable<Slot extends AnyGameSlot, E extends string> = Pick<
  GameDefinition<Slot, never, E, object, object, object>,
  'canStart' | 'start'
>;

export function startGame<Slot extends AnyGameSlot, E extends string = never>(
  game: Startable<Slot, E>,
  room: Room<Slot>,
  playerId: string,
  now: number,
  random?: () => number,
): RoomChange<Slot, RoomActionErrorCode | E> {
  const ctx = contextOf(room, now, random);
  return asHost(room, playerId, () => {
    const allowed = game.canStart(room.game, ctx);
    return allowed.ok ? { ok: true, slot: game.start(room.game, ctx) } : allowed;
  });
}

interface Reducer<Slot, Move, E extends string> {
  reduce(slot: Slot, action: GameAction<Move>, ctx: GameContext): SlotResult<Slot, E>;
}

/** A player's move. */
export function play<Slot extends AnyGameSlot, Move, E extends string>(
  game: Reducer<Slot, Move, E>,
  room: Room<Slot>,
  playerId: string,
  move: Move,
  now: number,
): RoomChange<Slot, E> {
  return withSlot(room, game.reduce(room.game, { type: 'player', playerId, move }, contextOf(room, now)));
}

/** The time is over, or somebody's phone went offline or came back. The game can't refuse it. */
export function tellGame<Slot extends AnyGameSlot, Move, E extends string>(
  game: Reducer<Slot, Move, E>,
  room: Room<Slot>,
  action: Exclude<GameAction<Move>, { type: 'player' }>,
  now: number,
): Room<Slot> {
  const result = withSlot(room, game.reduce(room.game, action, contextOf(room, now)));
  return result.ok ? result.room : room;
}

/** The game hears of somebody new, if it wants to know. */
export function welcome<Slot extends AnyGameSlot>(
  game: { playerJoined?(slot: Slot, playerId: string, ctx: GameContext): Slot },
  room: Room<Slot>,
  playerId: string,
  now: number,
): Room<Slot> {
  return game.playerJoined ? { ...room, game: game.playerJoined(room.game, playerId, contextOf(room, now)) } : room;
}

/** A game the room has left for another one, kept while the room is open. */
export interface GameAside {
  /** The settings and the memory; the results are closed. */
  slot: AnyGameSlot;
  /** Who was in the room then. */
  playerIds: readonly string[];
}

export function putAside(room: Room): GameAside {
  return { slot: { ...room.game, state: null }, playerIds: room.players.map((p) => p.id) };
}

/** The room with another game in it: as it was left (`aside`), told of who has gone and come since, or a new one (`fresh`). */
export function bringGame(game: AnyGame, room: Room, aside: GameAside | undefined, fresh: () => AnyGameSlot, now: number): Room {
  const known = aside?.playerIds ?? [];
  const gone = known.filter((id) => !room.players.some((p) => p.id === id));
  const newcomers = room.players.filter((p) => !known.includes(p.id));
  let next: Room = { ...room, game: aside?.slot ?? fresh() };
  for (const playerId of gone) next = tellGame(game, next, { type: 'playerLeft', playerId }, now);
  for (const { id } of newcomers) next = welcome(game, next, id, now);
  return next;
}

export function momentOf<Slot extends AnyGameSlot>(room: Room<Slot>): Moment<Slot> {
  const { code, company, game } = room;
  return { code, company: company && { name: company.name }, players: withoutTokens(room), game };
}

/** The player leaves for good: the core takes them out, the game decides what becomes of it. null: nobody is left. */
export function leaveRoom<Slot extends AnyGameSlot, Move, E extends string>(
  game: Reducer<Slot, Move, E>,
  room: Room<Slot>,
  playerId: string,
  now: number,
): Room<Slot> | null {
  const without = removePlayer(room, playerId);
  if (!without) return null;
  return tellGame(game, without, { type: 'playerLeft', playerId }, now);
}

/** The room as this player (or a spectator: null) may see it, in their language. */
export function viewOf<Slot extends AnyGameSlot, LobbyView extends object, View extends object>(
  game: Pick<GameDefinition<Slot, never, never, object, LobbyView, View>, 'info' | 'phase' | 'lobbyView' | 'view'>,
  room: Room<Slot>,
  playerId: string | null,
  now: number,
) {
  const viewer: Viewer = { playerId, lang: room.players.find((p) => p.id === playerId)?.lang ?? 'ru' };
  const ctx = contextOf(room, now);
  return {
    ...commonView(room, playerId),
    phase: phaseOf(game, room),
    game: { id: game.info.id, ...game.lobbyView(room.game, viewer, ctx), ...game.view(room.game, viewer, ctx) },
  };
}
