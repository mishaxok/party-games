// Talking to /api/photos and /api/drawings (server/src/photos/http.ts). The key to the photos is the player's place in the
// room; it goes in a header, so a photo can't be an <img src>: Picture.tsx draws it.
import { DRAWINGS_API, PHOTOS_API, photoAuthorization, type PhotoErrorCode, type PhotoResponse, type Drawing, type SavedSession, type Warp } from '@party/shared';

export type PhotoProblem = PhotoErrorCode | 'NETWORK';
export type PhotoOutcome<T> = { ok: true; value: T } | { ok: false; problem: PhotoProblem };

/** On a bad connection it is better to say so than to wait forever. */
const TIMEOUT_MS = 20_000;

async function request<T>(session: SavedSession, path: string, init: RequestInit, read: (res: Response) => Promise<T>): Promise<PhotoOutcome<T>> {
  try {
    const res = await fetch(path, {
      ...init,
      headers: { ...init.headers, Authorization: photoAuthorization(session) },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) return { ok: true, value: await read(res) };
    const { error } = (await res.json()) as { error: PhotoErrorCode };
    return { ok: false, problem: error };
  } catch {
    // No answer, or not from our server: Cloudflare says in HTML that it is down.
    return { ok: false, problem: 'NETWORK' };
  }
}

/** The answer is the photo's id; the game tells the others about it. */
export const sendPhoto = (session: SavedSession, photo: Blob): Promise<PhotoOutcome<string>> =>
  request(session, PHOTOS_API, { method: 'POST', body: photo, headers: { 'Content-Type': 'image/jpeg' } }, async (res) => ((await res.json()) as PhotoResponse).id);

export const loadPhoto = (session: SavedSession, id: string): Promise<PhotoOutcome<Blob>> =>
  request(session, `${PHOTOS_API}/${encodeURIComponent(id)}`, {}, (res) => res.blob());

/** What was done to a face comes from the same place: the card knows which of the two an id is. */
export const loadWarp = (session: SavedSession, id: string): Promise<PhotoOutcome<Warp>> =>
  request(session, `${DRAWINGS_API}/${encodeURIComponent(id)}`, {}, async (res) => (await res.json()) as Warp);

export const loadDrawing = (session: SavedSession, id: string): Promise<PhotoOutcome<Drawing>> =>
  request(session, `${DRAWINGS_API}/${encodeURIComponent(id)}`, {}, async (res) => (await res.json()) as Drawing);
