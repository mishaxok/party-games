// HTTP API of the photos: /api/photos (see shared/src/photos.ts).
//   POST /api/photos       a photo the game waits for: the body is a JPEG
//   GET  /api/photos/:id   a photo of your room
//   GET  /api/drawings/:id a drawing of your room, or what was done to a face, as JSON (see drawing.ts and warp.ts in shared)
// Not through the socket: a message there is at most 32 KB. Who asks is in the Authorization header;
// a wrong room, player or token all get the same answer, so it tells nothing about codes.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { DRAWINGS_API, PHOTO_LIMITS, PHOTOS_API, type PhotoErrorCode, type PhotoResponse, type SavedSession, type Artwork } from '@party/shared';
import type { RoomPhotos } from '../core/socket.js';
import type { BlockKind } from '../metrics.js';
import { createRateLimiter, type RateLimiter } from '../packs/rateLimit.js';
import { cleanJpeg } from './jpeg.js';

const MINUTE = 60_000;

export interface PhotosApi {
  /** Handles the request if it is for /api/photos or /api/drawings; false if it is not. */
  handle(req: IncomingMessage, res: ServerResponse): Promise<boolean>;
}

const STATUS: Record<PhotoErrorCode, number> = {
  UNAUTHORIZED: 401,
  NOT_FOUND: 404,
  NOT_NOW: 409,
  TOO_LARGE: 413,
  NOT_A_PHOTO: 400,
  NO_ROOM_LEFT: 507,
  RATE_LIMITED: 429,
  BAD_REQUEST: 400,
};

export function createPhotosApi(
  rooms: RoomPhotos,
  {
    /** For each player: a phone may take a photo anew many times, but not all day long. */
    uploads = createRateLimiter({ limit: 30, windowMs: 10 * MINUTE }),
    report = () => {},
  }: { uploads?: RateLimiter; report?: (kind: BlockKind) => void } = {},
): PhotosApi {
  return {
    async handle(req, res) {
      const path = (req.url ?? '').split('?')[0]!;
      const isDrawing = path.startsWith(`${DRAWINGS_API}/`);
      if (!isDrawing && path !== PHOTOS_API && !path.startsWith(`${PHOTOS_API}/`)) return false;
      // Photos of friends: no cache on the way may keep them.
      res.setHeader('Cache-Control', 'no-store');
      if (isDrawing) showDrawing(req, res, path.slice(DRAWINGS_API.length + 1));
      else await route(req, res, path === PHOTOS_API ? null : path.slice(PHOTOS_API.length + 1));
      return true;
    },
  };

  function showDrawing(req: IncomingMessage, res: ServerResponse, id: string): void {
    const send = (status: number, body: Artwork | { error: PhotoErrorCode }) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const session = sessionOf(req.headers.authorization);
    if (!session || !rooms.isPlayer(session)) return send(STATUS.UNAUTHORIZED, { error: 'UNAUTHORIZED' });
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return send(405, { error: 'BAD_REQUEST' });
    }
    const drawing = rooms.drawing(session, id);
    return drawing ? send(200, drawing) : send(STATUS.NOT_FOUND, { error: 'NOT_FOUND' });
  }

  async function route(req: IncomingMessage, res: ServerResponse, id: string | null): Promise<void> {
    const send = (status: number, body: PhotoResponse | { error: PhotoErrorCode }) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const fail = (error: PhotoErrorCode, status = STATUS[error]) => {
      // A photo that nobody is going to read may still be on its way.
      if (!req.complete) res.setHeader('Connection', 'close');
      send(status, { error });
    };

    const session = sessionOf(req.headers.authorization);
    if (!session || !rooms.isPlayer(session)) return fail('UNAUTHORIZED');

    if (id !== null) {
      if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        return fail('BAD_REQUEST', 405);
      }
      const photo = rooms.photo(session, id);
      if (!photo) return fail('NOT_FOUND');
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': photo.length, 'Cross-Origin-Resource-Policy': 'same-origin' });
      res.end(photo);
      return;
    }

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return fail('BAD_REQUEST', 405);
    }
    const waitMs = uploads.take(session.playerId);
    if (waitMs > 0) {
      report('photos');
      res.setHeader('Retry-After', String(Math.ceil(waitMs / 1000)));
      return fail('RATE_LIMITED');
    }
    if (req.headers['content-type'] !== 'image/jpeg') return fail('BAD_REQUEST', 415);
    const body = await readBody(req);
    if (!body) return fail('TOO_LARGE');
    const photo = cleanJpeg(body);
    if (!photo) return fail('NOT_A_PHOTO');
    const added = rooms.addPhoto(session, photo);
    return added.ok ? send(201, { id: added.id }) : fail(added.error);
  }
}

/** As `photoAuthorization` in shared writes it. */
function sessionOf(header: string | undefined): SavedSession | null {
  const match = /^Bearer ([^.\s]+)\.([^.\s]+)\.([^.\s]+)$/.exec(header ?? '');
  return match && { code: match[1]!, playerId: match[2]!, sessionToken: match[3]! };
}

/** null: more than a photo may have, and the rest of it is not read; or the phone has gone, and nobody hears the answer. */
async function readBody(req: IncomingMessage): Promise<Buffer | null> {
  if (Number(req.headers['content-length'] ?? 0) > PHOTO_LIMITS.bytes) return null;
  const chunks: Buffer[] = [];
  let size = 0;
  // Not `for await`: leaving the loop would close the connection before the answer is sent.
  return new Promise((resolve) => {
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > PHOTO_LIMITS.bytes) {
        req.pause();
        resolve(null);
      } else chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', () => resolve(null));
  });
}
