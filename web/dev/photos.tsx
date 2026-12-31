// A page to try the photos and the drawings over them on a real phone, without a trip around them: `npm run photos:try`.
// Not a part of the site: `npm run build` doesn't see it. The server: server/src/photos/try.fixture.ts.
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Drawing, DrawingEntry, SavedSession } from '@party/shared';
import { Avatars } from '../src/games/who/Avatar';
import { DrawingPad } from '../src/games/who/DrawingPad';
import { Portrait } from '../src/games/who/Portrait';
import { PhotoAlbum } from '../src/photos/PhotoAlbum';
import { PhotoTaker } from '../src/photos/PhotoTaker';
import type { AnyRoom } from '../src/room/game';
import { loadSession, saveSession, sessionToSave } from '../src/room/session';
import { sendMove, socket } from '../src/room/socket';
import { startSettings } from '../src/settings/settings';
import '../src/index.css';
import '../src/settings/themes.css';

/** As try.fixture.ts shows its room. */
type TryRoom = AnyRoom & { game: { photos: Record<string, string>; entry: DrawingEntry; drawings: Record<string, Drawing> } };

/** The first phone opens a room; its code goes into the address for the others. A reload comes back to the same place. */
async function enter() {
  const code = window.location.hash.slice(1);
  const saved = loadSession();
  if (saved && saved.code === code) {
    const back = await socket.emitWithAck('room:resume', saved);
    if (back.ok) return back;
  }
  const name = `Phone ${Math.floor(Math.random() * 1000)}`;
  const entered = code ? await socket.emitWithAck('room:join', { code, name }) : await socket.emitWithAck('room:create', { name, game: 'photos' });
  if (!entered.ok) throw new Error(entered.error);
  window.location.hash = entered.room.code;
  return entered;
}

/** There is no time limit here. */
const STEP = { id: 'try', endsAt: null };

function TryPhotos() {
  const [room, setRoom] = useState<TryRoom | null>(null);
  const [session, setSession] = useState<SavedSession | null>(null);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    const onState = (now: AnyRoom) => setRoom(now as TryRoom);
    // Again after the camera, too: the phone may have lost the connection behind it.
    const onConnect = () =>
      void enter().then(
        (entered) => {
          const mine = sessionToSave(entered);
          saveSession(mine);
          setSession(mine);
          onState(entered.room);
          setConnected(true);
        },
        (error: unknown) => setProblem(String(error)),
      );
    const onDisconnect = () => setConnected(false);
    socket.on('room:state', onState);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    if (socket.connected) onConnect();
    return () => {
      socket.off('room:state', onState);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, []);

  if (problem) return <p className="error">{problem}</p>;
  if (!room || !session) return null;
  const { photos, entry, drawings } = room.game;
  const photo = photos[session.playerId] ?? null;

  async function send(drawing: Drawing) {
    setBusy(true);
    const { ok } = await sendMove({ type: 'answer', answer: drawing } as { type: string });
    setBusy(false);
    return ok;
  }

  return (
    <main className="app">
      <h1>{room.code}</h1>
      <p className="muted">Open this address on another phone: {window.location.href}</p>
      <Avatars value={Object.fromEntries(room.players.map(({ id }, i) => [id, i]))}>
        <PhotoAlbum session={session}>
          <DrawingPad
            key={photo}
            entry={entry}
            playerId={session.playerId}
            photo={photo}
            label="Your drawing"
            step={STEP}
            busy={busy}
            connected={connected}
            onDraft={async (drawing) => (await sendMove({ type: 'draft', texts: drawing } as { type: string })).ok}
            onSend={send}
          />
          <PhotoTaker sent={photo} connected={connected} />
          {room.players
            .filter(({ id }) => id !== session.playerId)
            .map(({ id, name }) => (
              <section key={id} className="card">
                <h2>{name}</h2>
                <Portrait playerId={id} photo={photos[id] ?? null} label={name} drawing={drawings[id] ?? []} />
              </section>
            ))}
        </PhotoAlbum>
      </Avatars>
    </main>
  );
}

startSettings();
createRoot(document.getElementById('root')!).render(<StrictMode><TryPhotos /></StrictMode>);
