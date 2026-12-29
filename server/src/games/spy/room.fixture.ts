// Tests play in a whole room, through the core and the module (definition.ts), as the socket does.
import { spyRoom, type RoomView, type SpyRoomView } from '@party/shared';
import * as core from '../../core/game.js';
import { addPlayer, type Player } from '../../core/rooms.js';
import { testCatalog } from './catalog.fixture.js';
import type { SpyCatalog } from './content.js';
import { spyGame } from './definition.js';
import * as rules from './game.js';
import type { SpyMove } from './moves.js';
import { addCustomSet as addSet, type CustomSet } from './settings.js';
import * as state from './state.js';
import type { Round, SpyRoom } from './state.js';

const spy = spyGame(testCatalog);

export const join = (room: SpyRoom, newcomer: Player, isOwner = false) =>
  addPlayer(room, newcomer, core.entryOf(spy, room), isOwner);
export const leave = (room: SpyRoom, playerId: string) => core.leaveRoom(spy, room, playerId, Date.now());

export const startRound = (room: SpyRoom, playerId: string, catalog: SpyCatalog, now: number, random?: () => number) =>
  core.startGame(spyGame(catalog), room, playerId, now, random);
export const updateSettings = (room: SpyRoom, playerId: string, patch: unknown, catalog: SpyCatalog) =>
  core.asHost(room, playerId, () => spyGame(catalog).changeSettings(room.game, patch, core.contextOf(room, 0)));
export const addCustomSet = (room: SpyRoom, playerId: string, custom: CustomSet) =>
  core.asHost(room, playerId, () => addSet(room.game, custom));

const play = (room: SpyRoom, playerId: string, move: SpyMove, now = 0) => core.play(spy, room, playerId, move, now);
export const chooseTarget = (room: SpyRoom, playerId: string, targetId: unknown) =>
  play(room, playerId, { type: 'ask', targetId });
export const confirmAsked = (room: SpyRoom, playerId: string, now = 0) => play(room, playerId, { type: 'asked' }, now);
export const dropTarget = (room: SpyRoom, playerId: string) => play(room, playerId, { type: 'unask' });
/** The whole turn: chooses whom to ask, and the question has been asked. */
export const passTurn = (room: SpyRoom, playerId: string, targetId: unknown, now: number) => {
  const chosen = chooseTarget(room, playerId, targetId);
  return chosen.ok ? confirmAsked(chosen.room, playerId, now) : chosen;
};
export const askQuestion = (room: SpyRoom, playerId: string, targetId: unknown, text: unknown, now: number) =>
  play(room, playerId, { type: 'question', targetId, text }, now);
export const answerQuestion = (room: SpyRoom, playerId: string, text: unknown, now: number) =>
  play(room, playerId, { type: 'answer', text }, now);
export const castVote = (room: SpyRoom, playerId: string, suspectId: unknown, now = 0) =>
  play(room, playerId, { type: 'vote', suspectId }, now);
/** The time given by the game's deadline is over. */
export const timeOut = (room: SpyRoom, now = 0) => core.tellGame(spy, room, { type: 'timeout' }, now);
export const deadlineOf = (room: SpyRoom) => spy.deadline(room.game, core.contextOf(room, 0));
export const guessSecret = (room: SpyRoom, playerId: string, guess: unknown) =>
  play(room, playerId, { type: 'guess', guess });
export const endRound = (room: SpyRoom, playerId: string) => play(room, playerId, { type: 'end' });
export const backToLobby = (room: SpyRoom, playerId: string) => play(room, playerId, { type: 'toLobby' });
export const resolveVotes = (room: SpyRoom): SpyRoom => ({
  ...room,
  game: rules.resolveVotes(room.game, core.contextOf(room, 0)),
});

export const phaseOf = (room: SpyRoom) => core.phaseOf(spy, room);
export const roundOf = (room: SpyRoom) => state.roundOf(room.game);
export const resultOf = (room: SpyRoom) => state.resultOf(room.game);
/** What this player's phone gets; null: a spectator. */
export const toRoomView = (room: SpyRoom, playerId: string | null): RoomView =>
  spyRoom(core.viewOf(spy, room, playerId, 0) as SpyRoomView);
export const cardFor = (room: SpyRoom, playerId: string) => toRoomView(room, playerId).card;

export const withRound = (room: SpyRoom, round: Round): SpyRoom => ({ ...room, game: state.withRound(room.game, round) });
/** The room in the middle of its first round. */
export const inRound = (room: SpyRoom, round: Round): SpyRoom => {
  const { game } = room;
  return withRound({ ...room, game: { ...game, memory: { ...game.memory, roundNumber: 1 } } }, round);
};
