import { io, type Socket } from 'socket.io-client';
import { ROOMS_NAMESPACE, type SpyClientToServerEvents, type SpyServerToClientEvents } from '@party/shared';

// Same origin as the page. One namespace for all games: the server finds the room by its code.
export const socket: Socket<SpyServerToClientEvents, SpyClientToServerEvents> = io(ROOMS_NAMESPACE);
