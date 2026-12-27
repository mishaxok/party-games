import { useEffect, useRef, useState } from 'react';
import {
  SPY,
  gameById,
  gameRoomPath,
  spyRoom,
  type LocationSetInfo,
  type WordSetInfo,
  type RoomSettings,
  type RoomView,
  type SavedSession,
  type SpyEnterResult,
  type SpyRoomView,
} from '@party/shared';
import { roomCue } from '../sound/cues';
import { playCue } from '../sound/play';
import { gameActions } from './actions';
import { loadOwnerToken, saveOwnerToken } from '../owner';
import { getT, useLang, useT } from '../i18n';
import type { Lang } from '../i18n/languages';
import { getLang } from '../settings/settings';
import type { DeleteCompanyOutcome, PinOutcome, SettingsOutcome } from './errors';
import { syncClock } from './clock';
import { GameScreen } from './GameScreen';
import { HomeScreen } from './HomeScreen';
import { HowToPlay } from './HowToPlay';
import { LobbyScreen } from './LobbyScreen';
import { ResultsScreen } from './ResultsScreen';
import { rulesLabel, spyRules } from './rules';
import { clearSession, loadSession, saveSession, sessionToSave, shouldResume } from './session';
import { socket } from './socket';
import { useWakeLock } from './useWakeLock';

interface Session {
  playerId: string;
  /** Which game the room plays: the address follows it. */
  gameId: string;
  room: RoomView;
  locationSets: LocationSetInfo[];
  wordSets: WordSetInfo[];
  /** The language the server speaks to us in: of the locations and words, not of our own texts. */
  lang: Lang;
}

const toSession = ({ playerId, room, catalog }: Extract<SpyEnterResult, { ok: true }>, lang: Lang): Session => ({
  playerId,
  gameId: room.game.id,
  room: spyRoom(room),
  ...catalog,
  lang,
});

export function SpyApp({ codeFromUrl }: { codeFromUrl: string }) {
  const t = useT();
  const lang = useLang();
  const [connected, setConnected] = useState(socket.connected);
  /** The server said it is stopping for an update: explain the coming disconnect. */
  const [restarting, setRestarting] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [resumingCode, setResumingCode] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // The rules never open by themselves, only with the "?" button.
  const [showRules, setShowRules] = useState(false);

  // Socket handlers are set up once, so they read fresh values through refs.
  /** The invite in the address bar matters only for the first connection. */
  const inviteCode = useRef(codeFromUrl);
  /** Another tab took over this player: don't fight back on reconnect. */
  const replaced = useRef(false);

  useEffect(() => {
    async function resume(saved: SavedSession) {
      setResumingCode(saved.code);
      const lang = getLang();
      try {
        // The owner token too: after a restart a company's room is entered again, and the owner leads it.
        const result: SpyEnterResult = await socket
          .timeout(5000)
          .emitWithAck('room:resume', { ...saved, lang, ownerToken: loadOwnerToken() ?? undefined });
        if (result.ok) {
          // The same place, or (a company's room after a restart) a new one: remember what came back.
          saveSession(sessionToSave(result));
          setSession(toSession(result, lang));
          setError('');
        } else {
          // Refused for now, not gone: the next connection tries again.
          if (result.error !== 'TOO_MANY_TRIES') clearSession();
          setSession(null);
          setError(
            result.error === 'ROOM_NOT_FOUND'
              ? getT().connection.roomClosed
              : getT().errors.room[result.error],
          );
        }
      } catch {
        // No answer: keep everything as is, the next reconnect tries again.
      } finally {
        setResumingCode(null);
      }
    }

    const onConnect = () => {
      setConnected(true);
      setRestarting(false);
      void syncClock(() => socket.timeout(3000).emitWithAck('clock:sync'));

      const saved = loadSession();
      const invite = inviteCode.current;
      inviteCode.current = '';
      if (!saved || replaced.current) return;
      if (shouldResume(saved, invite)) void resume(saved);
      else clearSession(); // opened with an invite to another room: start fresh there
    };
    // Lost connection: keep the screen, the server keeps our place for a while.
    const onDisconnect = () => setConnected(false);
    const onState = (room: SpyRoomView) =>
      setSession((current) =>
        current && current.room.code === room.code ? { ...current, gameId: room.game.id, room: spyRoom(room) } : current,
      );
    const onRestarting = () => setRestarting(true);
    const onEnded = () => {
      replaced.current = true;
      setSession(null);
      setError(getT().connection.otherTab);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:state', onState);
    socket.on('session:ended', onEnded);
    socket.on('server:restarting', onRestarting);
    if (socket.connected) onConnect();
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room:state', onState);
      socket.off('session:ended', onEnded);
      socket.off('server:restarting', onRestarting);
    };
  }, []);

  // Another language chosen in a room: the server's locations and words follow.
  const serverLang = session?.lang;
  useEffect(() => {
    if (!connected || !serverLang || serverLang === lang) return;
    socket
      .timeout(5000)
      .emitWithAck('player:setLang', { lang })
      .then((result) => {
        if (!result.ok) return;
        setSession((current) => current && { ...current, ...result.catalog, lang });
      })
      .catch(() => undefined); // no answer: coming back to the room brings the language too
  }, [connected, serverLang, lang]);

  // Sounds: what has changed in the room since the last time.
  const heardRoom = useRef<RoomView | null>(null);
  const room = session?.room ?? null;
  const playerId = session?.playerId ?? '';
  useEffect(() => {
    const cue = roomCue(heardRoom.current, room, playerId);
    heardRoom.current = room;
    if (cue) playCue(cue);
  }, [room, playerId]);

  // In a room, the screen stays on (a locked phone loses its connection).
  useWakeLock(session !== null);

  // The tab title names the room: handy with several tabs or in the app switcher.
  useEffect(() => {
    document.title = session ? `${t.spy} · ${session.room.code}` : t.spy;
  }, [session, t]);

  // Keep the address bar in sync, so the lobby URL is the invite link.
  useEffect(() => {
    if (resumingCode) return;
    const path = session ? gameRoomPath(gameById(session.gameId) ?? SPY, session.room.code) : SPY.path;
    if (window.location.pathname !== path) window.history.replaceState(null, '', path);
  }, [session, resumingCode]);

  async function enter(request: Promise<SpyEnterResult>) {
    setBusy(true);
    setError('');
    try {
      const result = await request;
      if (result.ok) {
        replaced.current = false;
        saveSession(sessionToSave(result));
        setSession(toSession(result, lang));
      } else {
        setError(t.errors.room[result.error]);
      }
    } catch {
      setError(t.errors.room.NO_RESPONSE);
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

  async function pin(name: string): Promise<PinOutcome> {
    try {
      const result = await socket.timeout(5000).emitWithAck('room:pin', { name, ownerToken: loadOwnerToken() ?? undefined });
      // The server issues a token to a browser that has none: keep it, it makes us the owner.
      if (result.ok) saveOwnerToken(result.ownerToken);
      return result;
    } catch {
      return { ok: false, error: 'NO_RESPONSE' };
    }
  }

  async function deleteCompany(): Promise<DeleteCompanyOutcome> {
    try {
      return await socket.timeout(5000).emitWithAck('company:delete');
    } catch {
      return { ok: false, error: 'NO_RESPONSE' };
    }
  }

  async function addPack(packId: string, ownerToken: string): Promise<SettingsOutcome> {
    try {
      return await socket.timeout(5000).emitWithAck('room:addPack', { packId, ownerToken });
    } catch {
      return { ok: false, error: 'NO_RESPONSE' };
    }
  }

  function leave() {
    socket.emit('room:leave');
    clearSession();
    setSession(null);
  }

  let screen;
  if (resumingCode && !session) {
    screen = <p className="muted hint">{t.connection.returning(resumingCode)} ⏳</p>;
  } else if (session?.room.phase === 'playing') {
    screen = <GameScreen room={session.room} playerId={session.playerId} actions={gameActions} onLeave={leave} />;
  } else if (session?.room.phase === 'results') {
    screen = <ResultsScreen room={session.room} playerId={session.playerId} actions={gameActions} onLeave={leave} />;
  } else if (session) {
    screen = (
      <LobbyScreen
        room={session.room}
        playerId={session.playerId}
        locationSets={session.locationSets}
        wordSets={session.wordSets}
        onUpdateSettings={updateSettings}
        onAddPack={addPack}
        onPin={pin}
        onDeleteCompany={deleteCompany}
        onStartRound={gameActions.start}
        onLeave={leave}
      />
    );
  } else {
    screen = (
      <HomeScreen
        initialCode={codeFromUrl}
        busy={busy || !connected}
        error={error}
        onCreate={(name) => enter(socket.timeout(5000).emitWithAck('room:create', { name, game: SPY.id, lang }))}
        onJoin={(code, name) =>
          // The owner token makes the company's owner its host (it goes to our server only).
          enter(socket.timeout(5000).emitWithAck('room:join', { code, name, lang, ownerToken: loadOwnerToken() ?? undefined }))
        }
      />
    );
  }

  const settings = session?.room.settings;
  return (
    <main className="app">
      {restarting ? (
        <p className="banner" role="status">
          {t.connection.updating} ⏳
        </p>
      ) : (
        !connected && (
          <p className="banner">
            {session ? t.connection.lostInRoom : t.connection.lost} ⏳
          </p>
        )
      )}
      {/* Offline, every button is disabled (the card still opens): actions would be lost anyway. */}
      <fieldset className="screen" disabled={!connected}>
        {screen}
      </fieldset>
      {/* Outside the fieldset: the rules open even without a connection. */}
      <button type="button" className="corner-btn" aria-label={t.rules.title} onClick={() => setShowRules(true)}>
        ?
      </button>
      {showRules && (
        <HowToPlay
          cards={spyRules(t, settings?.mode, settings?.difficulty, settings?.online)}
          label={settings && rulesLabel(t, settings.mode, settings.difficulty, settings.online)}
          onClose={() => setShowRules(false)}
        />
      )}
    </main>
  );
}
