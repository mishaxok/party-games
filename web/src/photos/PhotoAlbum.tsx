import { createContext, useContext, useState, type ReactNode } from 'react';
import type { Drawing, SavedSession, Warp } from '@party/shared';

interface Album {
  /** The key to the photos of the room. */
  session: SavedSession;
  /** Those already on this phone, by their ids: the next screen shows them at once. */
  photos: Map<string, Blob>;
  /** The same for what the players have drawn on them. */
  drawings: Map<string, Drawing>;
  /** …and for what they have done to their faces. */
  warps: Map<string, Warp>;
}

const AlbumContext = createContext<Album | null>(null);

/** Everything about photos is inside of it. Give it a `key`: another key forgets the photos. */
export function PhotoAlbum({ session, children }: { session: SavedSession; children: ReactNode }) {
  const [photos] = useState(() => new Map<string, Blob>());
  const [drawings] = useState(() => new Map<string, Drawing>());
  const [warps] = useState(() => new Map<string, Warp>());
  return <AlbumContext value={{ session, photos, drawings, warps }}>{children}</AlbumContext>;
}

export function useAlbum(): Album {
  const album = useContext(AlbumContext);
  if (!album) throw new Error('No PhotoAlbum around');
  return album;
}
