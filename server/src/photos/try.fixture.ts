// A server to try the photos on real phones, until a card asks for them: `npm run photos:try`.
// The real rooms, the real /api/photos and the real security headers; only the game is made up:
// everybody may send a photo at any time. The page: web/dev/photos.tsx. Not in the build.
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { createCompanyStore } from '../companies/store.js';
import type { GameDefinition } from '../core/game.js';
import type { GameSlot } from '../core/rooms.js';
import { registerRooms } from '../core/socket.js';
import { openDatabase } from '../db/database.js';
import { setSecurityHeaders } from '../securityHeaders.js';
import { serveStatic } from '../static.js';
import { createPhotosApi } from './http.js';

type Slot = GameSlot<object, { photos: Record<string, string> }, object>;

const tryGame = {
  info: { id: 'photos', path: '/photos', minPlayers: 1, maxPlayers: 12 },
  newSlot: () => ({ settings: {}, memory: { photos: {} }, state: null }),
  restoreSlot: () => ({ settings: {}, memory: { photos: {} }, state: null }),
  changeSettings: (slot) => ({ ok: true, slot }),
  catalog: () => ({}),
  canStart: () => ({ ok: true }),
  start: (slot) => slot,
  parseMove: () => null,
  reduce: (slot) => ({ ok: true, slot }),
  photos: {
    take: (slot, playerId, id) => ({ ok: true, slot: { ...slot, memory: { photos: { ...slot.memory.photos, [playerId]: id } } } }),
    needed: ({ memory }) => Object.values(memory.photos),
  },
  deadline: () => null,
  phase: () => 'playing',
  lobbyView: ({ memory }) => ({ photos: memory.photos }),
  view: () => ({}),
  keepsPlaces: () => false,
} satisfies GameDefinition<Slot, never, never, object, object, object>;

const PORT = Number(process.env.PORT ?? 3300);
const PAGE = fileURLToPath(new URL('../../../web/dev/dist', import.meta.url));

const http = createServer((req, res) => {
  setSecurityHeaders(res);
  void photosApi.handle(req, res).then(async (handled) => {
    if (!handled && !(await serveStatic(req, res, PAGE))) res.writeHead(404).end();
  });
});
const rooms = registerRooms(new Server(http), [tryGame], 'photos', createCompanyStore(openDatabase(':memory:')));
const photosApi = createPhotosApi(rooms);

http.listen(PORT, () => {
  const addresses = Object.values(networkInterfaces()).flatMap((list) => list ?? []);
  for (const { address, family } of addresses) if (family === 'IPv4') console.log(`http://${address}:${PORT}/`);
});
