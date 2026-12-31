// The photos of all rooms, only in memory: never in the database, the log or a file. The core
// (core/socket.ts) throws away what the game of the room no longer needs.
import { randomUUID } from 'node:crypto';

const MB = 1024 * 1024;

/** The container has 512 MB, and the server itself takes about 100. */
export const STORE_LIMITS = { room: 12 * MB, server: 120 * MB };

export interface PhotoStore {
  /** The id of the photo; null: no room left. */
  add(code: string, photo: Buffer): string | null;
  /** Only with the code of its room. */
  get(code: string, id: string): Buffer | undefined;
  /** Deletes all the photos of the room but these. */
  keepOnly(code: string, ids: readonly string[]): void;
  /** Bytes of all the photos. */
  size(): number;
}

export function createPhotoStore(limits: typeof STORE_LIMITS = STORE_LIMITS): PhotoStore {
  const rooms = new Map<string, Map<string, Buffer>>();
  let total = 0;
  const sizeOf = (photos: ReadonlyMap<string, Buffer>) => [...photos.values()].reduce((sum, { length }) => sum + length, 0);

  return {
    add(code, photo) {
      const photos = rooms.get(code) ?? new Map<string, Buffer>();
      if (total + photo.length > limits.server || sizeOf(photos) + photo.length > limits.room) return null;
      const id = randomUUID();
      rooms.set(code, photos.set(id, photo));
      total += photo.length;
      return id;
    },
    get: (code, id) => rooms.get(code)?.get(id),
    keepOnly(code, ids) {
      const photos = rooms.get(code);
      if (!photos) return;
      for (const [id, { length }] of photos) {
        if (ids.includes(id)) continue;
        photos.delete(id);
        total -= length;
      }
      if (photos.size === 0) rooms.delete(code);
    },
    size: () => total,
  };
}
