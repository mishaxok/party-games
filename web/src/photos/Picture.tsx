import { useEffect, useRef, useState, type ReactNode } from 'react';
import { loadPhoto, type PhotoOutcome } from './api';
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

interface RoomPhotoProps {
  id: string;
  label: string;
  /** Shows the photo in another way than `Picture`. */
  children?: (photo: Blob) => ReactNode;
}

/** A photo of the room by its id. */
export function RoomPhoto({ id, label, children }: RoomPhotoProps) {
  const text = usePhotoTexts();
  const { session, photos } = useAlbum();
  const [loaded, setLoaded] = useState<{ id: string; outcome: PhotoOutcome<Blob> } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { code, playerId, sessionToken } = session;

  useEffect(() => {
    if (photos.has(id)) return;
    let gone = false;
    void loadPhoto({ code, playerId, sessionToken }, id).then((outcome) => {
      if (outcome.ok) photos.set(id, outcome.value);
      if (!gone) setLoaded({ id, outcome });
    });
    return () => {
      gone = true;
    };
  }, [code, playerId, sessionToken, photos, id, attempt]);

  const show = children ?? ((photo: Blob) => <Picture photo={photo} label={label} />);
  const known = photos.get(id);
  if (known) return show(known);
  // The one before may still be here while the next is on its way.
  const outcome = loaded?.id === id ? loaded.outcome : null;
  if (!outcome) {
    return (
      <p className="photo photo-empty muted" role="status">
        {text.loading}
      </p>
    );
  }
  if (outcome.ok) return show(outcome.value);
  return (
    <div className="photo photo-empty">
      <p className="muted">{text.notLoaded}</p>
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
