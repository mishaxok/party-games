// A server to try the photos and the drawings over them on real phones, without a trip around: `npm run photos:try`.
// The real rooms, the real /api/photos and the real security headers; only the game is made up:
// everybody may send a photo, draw on it and stretch it at any time. The page: web/dev/photos.tsx. Not in the build.
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { createCompanyStore } from '../companies/store.js';
import type { GameDefinition } from '../core/game.js';
import { drawingEntryOf, drawingsOf, newSketching, saveSketch, sendDrawing, withoutArtist, type Sketching } from '../games/who/drawing.js';
import { newWarping, saveWarp, sendWarp, warpEntryOf, warpsOf, withoutWarper, type Warping } from '../games/who/warping.js';
import type { GameSlot } from '../core/rooms.js';
import { registerRooms } from '../core/socket.js';
import { openDatabase } from '../db/database.js';
import { setSecurityHeaders } from '../securityHeaders.js';
import { serveStatic } from '../static.js';
import { createPhotosApi } from './http.js';

interface Memory {
  photos: Record<string, string>;
  sketching: Sketching;
  warping: Warping;
}
type Slot = GameSlot<object, Memory, object>;
/** As in "Кто из нас?": `answer` is "ready". */
type Move = { type: 'draft' | 'answer'; work: unknown };

const newSlot = (): Slot => ({ settings: {}, memory: { photos: {}, sketching: newSketching([]), warping: newWarping([]) }, state: null });
const withMemory = (slot: Slot, patch: Partial<Memory>): Slot => ({ ...slot, memory: { ...slot.memory, ...patch } });

const tryGame = {
  info: { id: 'photos', path: '/photos', minPlayers: 1, maxPlayers: 12 },
  newSlot,
  restoreSlot: newSlot,
  playerJoined: (slot, playerId) => {
    const { sketching, warping } = slot.memory;
    return withMemory(slot, {
      sketching: { sheets: { ...sketching.sheets, ...newSketching([playerId]).sheets } },
      warping: { sheets: { ...warping.sheets, ...newWarping([playerId]).sheets } },
    });
  },
  changeSettings: (slot) => ({ ok: true, slot }),
  catalog: () => ({}),
  canStart: () => ({ ok: true }),
  start: (slot) => slot,
  parseMove: ({ type, texts, answer }) => (type === 'draft' ? { type, work: texts } : type === 'answer' ? { type, work: answer } : null),
  reduce: (slot, action) => {
    const { sketching, warping } = slot.memory;
    if (action.type === 'playerLeft') return { ok: true, slot: withMemory(slot, { sketching: withoutArtist(sketching, action.playerId), warping: withoutWarper(warping, action.playerId) }) };
    if (action.type !== 'player') return { ok: true, slot };
    const { type, work } = action.move;
    // A changed face is a string, a drawing a list of lines.
    if (typeof work === 'string') {
      const next = (type === 'draft' ? saveWarp : sendWarp)(warping, action.playerId, work);
      return next ? { ok: true, slot: withMemory(slot, { warping: next }) } : { ok: false, error: 'INVALID_ACTION' };
    }
    const next = (type === 'draft' ? saveSketch : sendDrawing)(sketching, action.playerId, work);
    return next ? { ok: true, slot: withMemory(slot, { sketching: next }) } : { ok: false, error: 'INVALID_ACTION' };
  },
  photos: {
    take: (slot, playerId, id) => ({ ok: true, slot: { ...slot, memory: { ...slot.memory, photos: { ...slot.memory.photos, [playerId]: id } } } }),
    needed: ({ memory }) => Object.values(memory.photos),
  },
  deadline: () => null,
  phase: () => 'playing',
  // Everybody sees everything at once: here is nothing to play for.
  lobbyView: ({ memory }, { playerId }) => ({ photos: memory.photos, entry: drawingEntryOf(memory.sketching, playerId), drawings: drawingsOf(memory.sketching), face: warpEntryOf(memory.warping, playerId), faces: warpsOf(memory.warping) }),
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
