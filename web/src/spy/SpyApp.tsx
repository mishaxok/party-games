import { useEffect, useState } from 'react';
import {
  spyRoomPath,
  type EnterRoomResult,
  type LocationSetInfo,
  type RoomSettings,
  type RoomView,
} from '@party/shared';
import { ROOM_ERROR_TEXT, type GameOutcome, type SettingsOutcome } from './errors';
import { syncClock } from './clock';
import { GameScreen } from './GameScreen';
import { HomeScreen } from './HomeScreen';
import { LobbyScreen } from './LobbyScreen';
import { socket } from './socket';

interface Session {
  playerId: string;
  room: RoomView;
  locationSets: LocationSetInfo[];
}

export function SpyApp({ codeFromUrl }: { codeFromUrl: string }) {
  const [connected, setConnected] = useState(socket.connected);
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onConnect = () => {
      setConnected(true);
      void syncClock(() => socket.timeout(3000).emitWithAck('clock:sync'));
    };
    const onDisconnect = () => {
      setConnected(false);
      // The server drops us from the room on disconnect (reconnect comes in Stage 2).
      setSession((current) => {
        if (current) setError('Связь потеряна — зайди в комнату снова');
        return null;
      });
    };
    const onState = (room: RoomView) =>
      setSession((current) => (current && current.room.code === room.code ? { ...current, room } : current));

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:state', onState);
    if (socket.connected) onConnect();
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room:state', onState);
    };
  }, []);

  // Keep the address bar in sync, so the lobby URL is the invite link.
  useEffect(() => {
    const path = session ? spyRoomPath(session.room.code) : '/spy';
    if (window.location.pathname !== path) window.history.replaceState(null, '', path);
  }, [session]);

  async function enter(request: Promise<EnterRoomResult>) {
    setBusy(true);
    setError('');
    try {
      const result = await request;
      if (result.ok) setSession({ playerId: result.playerId, room: result.room, locationSets: result.locationSets });
      else setError(ROOM_ERROR_TEXT[result.error]);
    } catch {
      setError('Сервер не ответил — попробуй ещё раз');
    } finally {
      setBusy(false);
    }
  }

  async function updateSettings(patch: Partial<RoomSettings>): Promise<SettingsOutcome> {
    try {
      // The new settings arrive for everyone (us included) via 'room:state'.
      return await socket.timeout(5000).emitWithAck('room:updateSettings', patch);
    } catch {
      return { ok: false, error: 'NO_RESPONSE' };
    }
  }

  async function gameAction(event: 'game:start' | 'game:end'): Promise<GameOutcome> {
    try {
      return await socket.timeout(5000).emitWithAck(event);
    } catch {
      return { ok: false, error: 'NO_RESPONSE' };
    }
  }

  function leave() {
    socket.emit('room:leave');
    setSession(null);
  }

  return (
    <main className="app">
      {!connected && <p className="banner">Нет связи с сервером… ⏳</p>}
      {session?.room.phase === 'playing' ? (
        <GameScreen
          room={session.room}
          playerId={session.playerId}
          onEndRound={() => gameAction('game:end')}
          onLeave={leave}
        />
      ) : session ? (
        <LobbyScreen
          room={session.room}
          playerId={session.playerId}
          locationSets={session.locationSets}
          onUpdateSettings={updateSettings}
          onStartRound={() => gameAction('game:start')}
          onLeave={leave}
        />
      ) : (
        <HomeScreen
          initialCode={codeFromUrl}
          busy={busy || !connected}
          error={error}
          onCreate={(name) => enter(socket.timeout(5000).emitWithAck('room:create', { name }))}
          onJoin={(code, name) => enter(socket.timeout(5000).emitWithAck('room:join', { code, name }))}
        />
      )}
    </main>
  );
}
