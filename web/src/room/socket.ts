import { io, type Socket } from 'socket.io-client';
import {
  ROOMS_NAMESPACE,
  type EnterResult,
  type RoomActionErrorCode,
  type RoomClientToServerEvents,
  type RoomServerToClientEvents,
} from '@party/shared';
import type { AnyRoom } from './game';
import { answerOf, type MoveOutcome } from './outcomes';

/** The catalog, the settings and the moves are the game's: here they only pass through. */
type ClientEvents = RoomClientToServerEvents<AnyRoom, unknown, object, { type: string }, RoomActionErrorCode>;
export type AnyEnterResult = EnterResult<AnyRoom, unknown>;

export const TIMEOUT_MS = 5000;

// Same origin as the page. One namespace for all games: the server finds the room by its code.
export const socket: Socket<RoomServerToClientEvents<AnyRoom>, ClientEvents> = io(ROOMS_NAMESPACE);

/** Host only. The new state arrives via 'room:state', like after every move. */
export const startGame = (): Promise<MoveOutcome> => answerOf(() => socket.timeout(TIMEOUT_MS).emitWithAck('game:start'));

/** A move in the game; `Reason` says why this game may refuse one. */
export const sendMove = <Reason extends string>(move: { type: string }): Promise<MoveOutcome<Reason>> =>
  answerOf(() => socket.timeout(TIMEOUT_MS).emitWithAck('game:action', move));
