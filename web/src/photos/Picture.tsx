import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Drawing, SavedSession, Warp } from '@party/shared';
import { loadDrawing, loadPhoto, loadWarp, type PhotoOutcome } from './api';
import { useAlbum } from './PhotoAlbum';
import { usePhotoTexts } from './texts';

/** A picture on a canvas: the site's Content-Security-Policy lets no <img> show what is only in memory. */
export function Picture({ photo, label }: { photo: Blob; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let gone = false;
    createImageBitmap(photo).then(
      (picture) => {
        const target = canvas.current;
        if (!gone && target) {
          target.width = picture.width;
          target.height = picture.height;
          target.getContext('2d')?.drawImage(picture, 0, 0);
        }
        picture.close();
      },
      () => undefined, // our own JPEG: nothing to say if a browser can't read it
    );
    return () => {
      gone = true;
    };
  }, [photo]);
  return <canvas ref={canvas} className="photo" role="img" aria-label={label} />;
}

interface LoadedProps<T> {
  id: string;
  /** Those that are here already. */
  known: Map<string, T>;
  load: (session: SavedSession, id: string) => Promise<PhotoOutcome<T>>;
  words: { loading: string; notLoaded: string };
  children: (loaded: T) => ReactNode;
}

/** Brings something of the room by its id and keeps it in the album; says so if it can't. */
function Loaded<T>({ id, known, load, words, children }: LoadedProps<T>) {
  const text = usePhotoTexts();
  const { session } = useAlbum();
  const [loaded, setLoaded] = useState<{ id: string; outcome: PhotoOutcome<T> } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { code, playerId, sessionToken } = session;

  useEffect(() => {
    if (known.has(id)) return;
    let gone = false;
    void load({ code, playerId, sessionToken }, id).then((outcome) => {
      if (outcome.ok) known.set(id, outcome.value);
      if (!gone) setLoaded({ id, outcome });
    });
    return () => {
      gone = true;
    };
  }, [code, playerId, sessionToken, known, load, id, attempt]);

  const here = known.get(id);
  if (here !== undefined) return children(here);
  // The one before may still be here while the next is on its way.
  const outcome = loaded?.id === id ? loaded.outcome : null;
  if (!outcome) {
    return (
      <p className="photo photo-empty muted" role="status">
        {words.loading}
      </p>
    );
  }
  if (outcome.ok) return children(outcome.value);
  return (
    <div className="photo photo-empty">
      <p className="muted">{words.notLoaded}</p>
      <button
        type="button"
        onClick={() => {
          setLoaded(null);
          setAttempt(attempt + 1);
        }}
      >
        {text.again}
      </button>
    </div>
  );
}

interface RoomPhotoProps {
  id: string;
  label: string;
  /** Shows the photo in another way than `Picture`. */
  children?: (photo: Blob) => ReactNode;
}

/** A photo of the room by its id. */
export function RoomPhoto({ id, label, children }: RoomPhotoProps) {
  const text = usePhotoTexts();
  return (
    <Loaded id={id} known={useAlbum().photos} load={loadPhoto} words={text}>
      {children ?? ((photo) => <Picture photo={photo} label={label} />)}
    </Loaded>
  );
}

/** What somebody has drawn, by its id. */
export function RoomDrawing({ id, children }: { id: string; children: (drawing: Drawing) => ReactNode }) {
  return (
    <Loaded id={id} known={useAlbum().drawings} load={loadDrawing} words={usePhotoTexts().drawing}>
      {children}
    </Loaded>
  );
}

/** What somebody has done to their face, by its id. */
export function RoomWarp({ id, children }: { id: string; children: (warp: Warp) => ReactNode }) {
  return (
    <Loaded id={id} known={useAlbum().warps} load={loadWarp} words={usePhotoTexts()}>
      {children}
    </Loaded>
  );
}

const NOTHING: Drawing = [];

/** Several drawings as one, the first of them under the others. */
export function RoomDrawings({ ids, under = NOTHING, children }: { ids: readonly string[]; under?: Drawing; children: (all: Drawing) => ReactNode }) {
  const [id, ...rest] = ids;
  if (id === undefined) return children(under);
  return (
    <RoomDrawing id={id}>
      {(drawing) => (
        <OnTop under={under} drawing={drawing}>
          {(both) => (
            <RoomDrawings ids={rest} under={both}>
              {children}
            </RoomDrawings>
          )}
        </OnTop>
      )}
    </RoomDrawing>
  );
}

/** The same array until something changes: a new one would be painted again. */
function OnTop({ under, drawing, children }: { under: Drawing; drawing: Drawing; children: (both: Drawing) => ReactNode }) {
  return children(useMemo(() => [...under, ...drawing], [under, drawing]));
}
