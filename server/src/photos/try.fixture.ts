// A server to try the photos and the drawings over them on real phones, without a trip around: `npm run photos:try`.
// The real rooms, the real /api/photos and the real security headers; only the game is made up:
// everybody may send a photo and draw at any time. The page: web/dev/photos.tsx. Not in the build.
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { createCompanyStore } from '../companies/store.js';
import type { GameDefinition } from '../core/game.js';
import { drawingEntryOf, drawingsOf, newSketching, saveSketch, sendDrawing, withoutArtist, type Sketching } from '../games/who/drawing.js';
import type { GameSlot } from '../core/rooms.js';
import { registerRooms } from '../core/socket.js';
import { openDatabase } from '../db/database.js';
import { setSecurityHeaders } from '../securityHeaders.js';
import { serveStatic } from '../static.js';
import { createPhotosApi } from './http.js';

interface Memory {
  photos: Record<string, string>;
  sketching: Sketching;
}
type Slot = GameSlot<object, Memory, object>;
/** As in "Кто из нас?": `answer` is "ready". */
type Move = { type: 'draft' | 'answer'; drawing: unknown };

const newSlot = (): Slot => ({ settings: {}, memory: { photos: {}, sketching: newSketching([]) }, state: null });
const withSketching = (slot: Slot, sketching: Sketching): Slot => ({ ...slot, memory: { ...slot.memory, sketching } });

const tryGame = {
  info: { id: 'photos', path: '/photos', minPlayers: 1, maxPlayers: 12 },
  newSlot,
  restoreSlot: newSlot,
  playerJoined: (slot, playerId) => {
    const { sheets } = slot.memory.sketching;
    return withSketching(slot, { sheets: { ...sheets, ...newSketching([playerId]).sheets } });
  },
  changeSettings: (slot) => ({ ok: true, slot }),
  catalog: () => ({}),
  canStart: () => ({ ok: true }),
  start: (slot) => slot,
  parseMove: ({ type, texts, answer }) => (type === 'draft' ? { type, drawing: texts } : type === 'answer' ? { type, drawing: answer } : null),
  reduce: (slot, action) => {
    const { sketching } = slot.memory;
    if (action.type === 'playerLeft') return { ok: true, slot: withSketching(slot, withoutArtist(sketching, action.playerId)) };
    if (action.type !== 'player') return { ok: true, slot };
    const { type, drawing } = action.move;
    const next = (type === 'draft' ? saveSketch : sendDrawing)(sketching, action.playerId, drawing);
    return next ? { ok: true, slot: withSketching(slot, next) } : { ok: false, error: 'INVALID_ACTION' };
  },
  photos: {
    take: (slot, playerId, id) => ({ ok: true, slot: { ...slot, memory: { ...slot.memory, photos: { ...slot.memory.photos, [playerId]: id } } } }),
    needed: ({ memory }) => Object.values(memory.photos),
  },
  deadline: () => null,
  phase: () => 'playing',
  // Everybody sees every drawing at once: here is nothing to play for.
  lobbyView: ({ memory }, { playerId }) => ({ photos: memory.photos, entry: drawingEntryOf(memory.sketching, playerId), drawings: drawingsOf(memory.sketching) }),
  view: () => ({}),
  keepsPlaces: () => false,
} satisfies GameDefinition<Slot, Move, 'INVALID_ACTION', object, object, object>;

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
