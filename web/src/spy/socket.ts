import { io, type Socket } from 'socket.io-client';
import { SPY_NAMESPACE, type SpyClientToServerEvents, type SpyServerToClientEvents } from '@party/shared';

// Same origin as the page; "/spy" is the Socket.IO namespace of the game.
export const socket: Socket<SpyServerToClientEvents, SpyClientToServerEvents> = io(SPY_NAMESPACE);
