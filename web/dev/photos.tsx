// A page to try the photos on a real phone, without a trip around them: `npm run photos:try`.
// Not a part of the site: `npm run build` doesn't see it. The server: server/src/photos/try.fixture.ts.
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { SavedSession } from '@party/shared';
import { PhotoAlbum } from '../src/photos/PhotoAlbum';
import { PhotoTaker } from '../src/photos/PhotoTaker';
import { RoomPhoto } from '../src/photos/Picture';
import type { AnyRoom } from '../src/room/game';
import { socket } from '../src/room/socket';
import { startSettings } from '../src/settings/settings';
import '../src/index.css';
import '../src/settings/themes.css';

/** As try.fixture.ts shows its room. */
type TryRoom = AnyRoom & { game: { photos: Record<string, string> } };

/** The first phone opens a room; its code goes into the address for the others. */
async function enter() {
  const code = window.location.hash.slice(1);
  const name = `Phone ${Math.floor(Math.random() * 1000)}`;
  const entered = code ? await socket.emitWithAck('room:join', { code, name }) : await socket.emitWithAck('room:create', { name, game: 'photos' });
  if (!entered.ok) throw new Error(entered.error);
  window.location.hash = entered.room.code;
  return entered;
}

function TryPhotos() {
  const [room, setRoom] = useState<TryRoom | null>(null);
  const [session, setSession] = useState<SavedSession | null>(null);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    const onState = (now: AnyRoom) => setRoom(now as TryRoom);
    socket.on('room:state', onState);
    enter().then(
      (entered) => {
        setSession({ code: entered.room.code, playerId: entered.playerId, sessionToken: entered.sessionToken });
        onState(entered.room);
      },
      (error: unknown) => setProblem(String(error)),
    );
    return () => void socket.off('room:state', onState);
  }, []);

  if (problem) return <p className="error">{problem}</p>;
  if (!room || !session) return null;
  const { photos } = room.game;
  return (
    <main className="app">
      <h1>{room.code}</h1>
      <p className="muted">Open this address on another phone: {window.location.href}</p>
      <PhotoAlbum session={session}>
        <PhotoTaker sent={photos[session.playerId] ?? null} connected />
        {room.players
          .filter(({ id }) => id !== session.playerId && photos[id])
          .map(({ id, name }) => (
            <section key={id} className="card">
              <h2>{name}</h2>
              <RoomPhoto id={photos[id]!} label={name} />
            </section>
          ))}
      </PhotoAlbum>
    </main>
  );
}

startSettings();
createRoot(document.getElementById('root')!).render(<StrictMode><TryPhotos /></StrictMode>);
