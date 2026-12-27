// A phone for the tests: connects as the site does and reads the room as the screens do (spyRoom).
import { io, type ManagerOptions, type Socket, type SocketOptions } from 'socket.io-client';
import {
  ROOMS_NAMESPACE,
  spyEntered,
  spyRoom,
  type EnterRoomResult,
  type RoomView,
  type RoomServerToClientEvents,
  type SpyCatalogInfo,
  type SpyClientToServerEvents,
} from '@party/shared';

type Sent = SpyClientToServerEvents;
type Entering = 'room:create' | 'room:join' | 'room:resume';
type ReadEvents = Omit<Sent, Entering | 'player:setLang'> & {
  [E in Entering]: (payload: Parameters<Sent[E]>[0], ack: (result: EnterRoomResult) => void) => void;
} & {
  'player:setLang': (
    payload: Parameters<Sent['player:setLang']>[0],
    ack: (result: ({ ok: true } & SpyCatalogInfo) | { ok: false; error: 'NOT_IN_ROOM' }) => void,
  ) => void;
};
export type SpyPhone = Socket<RoomServerToClientEvents<RoomView>, ReadEvents>;

/** `url` is the server's address, without the namespace. */
export function connectPhone(url: string, options: Partial<ManagerOptions & SocketOptions> = {}): SpyPhone {
  const socket = io(url + ROOMS_NAMESPACE, { transports: ['websocket'], forceNew: true, ...options });
  // Every incoming event goes through here before the listeners.
  const incoming = socket as unknown as { onevent(packet: { data: unknown[] }): void };
  const pass = incoming.onevent.bind(socket);
  incoming.onevent = (packet) => {
    const [event, room] = packet.data;
    pass(event === 'room:state' ? { ...packet, data: [event, spyRoom(room as never)] } : packet);
  };
  const ask = socket.emitWithAck.bind(socket);
  socket.emitWithAck = async (event: string, ...args: unknown[]) => {
    const answer = await ask(event, ...args);
    if (/^room:(create|join|resume)$/.test(event)) return spyEntered(answer);
    if (event !== 'player:setLang' || !answer.ok) return answer;
    const { catalog, ...rest } = answer;
    return { ...rest, ...catalog };
  };
  return socket as unknown as SpyPhone;
}
