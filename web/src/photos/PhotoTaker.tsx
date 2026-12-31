import { useRef, useState, type ChangeEvent } from 'react';
import { sendPhoto } from './api';
import { useAlbum } from './PhotoAlbum';
import { Picture, RoomPhoto } from './Picture';
import { shrinkPhoto } from './shrink';
import { problemText, usePhotoTexts } from './texts';

interface Props {
  /** The photo the game already has from this player: after a reload it is still there. */
  sent: string | null;
  /** Without a connection one can take a photo, but not send it. */
  connected: boolean;
}

/**
 * Takes a selfie with the phone's own camera app: no permission is asked, and the site never sees the
 * camera itself. What is sent comes back through the game, as `sent`.
 */
export function PhotoTaker({ sent, connected }: Props) {
  const text = usePhotoTexts();
  const { session, photos } = useAlbum();
  const input = useRef<HTMLInputElement>(null);
  /** Taken, but not sent yet. */
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [withNote] = useState(() => !isNoteRead());

  const openCamera = () => input.current?.click();

  async function onTaken(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return; // changed their mind: what was there stays
    setBusy(true);
    setProblem('');
    const small = await shrinkPhoto(file);
    if (small) setPhoto(small);
    else setProblem(problemText(text, 'NOT_A_PHOTO'));
    if (input.current) input.current.value = ''; // the same file again is a choice, too
    setBusy(false);
  }

  async function send() {
    if (!photo || busy || !connected) return;
    setBusy(true);
    setProblem('');
    const outcome = await sendPhoto(session, photo);
    if (outcome.ok) {
      photos.set(outcome.value, photo);
      rememberNote();
      setPhoto(null);
    } else setProblem(problemText(text, outcome.problem));
    setBusy(false);
  }

  return (
    <div className="message-box">
      {/* "user": the front camera at once. On a computer it is a choice of a file. */}
      <input ref={input} type="file" accept="image/*" capture="user" hidden aria-label={text.take} onChange={(e) => void onTaken(e)} />
      {photo ? <Picture photo={photo} label={text.yours} /> : sent && <RoomPhoto id={sent} label={text.yours} />}
      {!photo && sent && <p className="muted hint">{text.sent}</p>}
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {photo && (
        <button type="button" className="primary" disabled={busy || !connected} onClick={() => void send()}>
          {text.send}
        </button>
      )}
      <button type="button" className={photo || sent ? undefined : 'primary'} disabled={busy} onClick={openCamera}>
        {photo || sent ? text.retake : text.take}
      </button>
      {withNote && !sent && <p className="muted hint">🔒 {text.privacy}</p>}
    </div>
  );
}

/** Who will see the photos is said until the first one is sent from this phone. */
const NOTE_KEY = 'photos:note';

// localStorage can throw (private mode, storage full): then it is said again.
function isNoteRead(): boolean {
  try {
    return localStorage.getItem(NOTE_KEY) !== null;
  } catch {
    return false;
  }
}

function rememberNote(): void {
  try {
    localStorage.setItem(NOTE_KEY, '1');
  } catch {
    // ignore
  }
}
