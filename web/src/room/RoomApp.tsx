import { useEffect, useRef, useState } from 'react';
import { gameRoomPath, type RoomErrorCode, type SavedSession } from '@party/shared';
import { playCue } from '../sound/play';
import { loadOwnerToken, saveOwnerToken } from '../owner';
import { getT, useLang, useT, type Texts } from '../i18n';
import { withNumber } from '../i18n/plural';
import type { Lang } from '../i18n/languages';
import { getLang } from '../settings/settings';
import { syncClock } from './clock';
import { part, usePart } from '../part';
import { PartStatus } from '../PartStatus';
import type { AnyRoom, SiteGame } from './game';
import { HomeScreen } from './HomeScreen';
import { HowToPlay } from './HowToPlay';
import { LobbyScreen } from './LobbyScreen';
import { answerOf, type DeleteCompanyOutcome, type PinOutcome, type SetGameOutcome, type SettingsOutcome } from './outcomes';
import { clearSession, loadSession, saveSession, sessionToSave, shouldResume } from './session';
import { socket, startGame, TIMEOUT_MS, type AnyEnterResult } from './socket';
import { useWakeLock } from './useWakeLock';

interface Session {
  playerId: string;
  sessionToken: string;
  room: AnyRoom;
  /** The game's built-in content to choose from. */
  catalog: unknown;
  /** The language the server speaks to us in: of the game's content, not of our own texts. */
  lang: Lang;
}

const toSession = ({ playerId, sessionToken, room, catalog }: Extract<AnyEnterResult, { ok: true }>, lang: Lang): Session => ({
  playerId,
  sessionToken,
  room,
  catalog,
  lang,
});

/** A game this version of the site has never heard of: a newer one has, so reloading brings it. */
const unknownGame: SiteGame['screens'] = part('unknown-game', () => Promise.reject(new Error('unknown game')));

interface Props {
  /** Every game of the site by its id. */
  games: Readonly<Record<string, SiteGame>>;
  /** The game whose page this is. In a room, the room says what is played. */
  pageGame: SiteGame;
  codeFromUrl: string;
}

/** From the game's page into a room and back: the same for every game, each brings its own screens. */
export function RoomApp({ games, pageGame, codeFromUrl }: Props) {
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

  // Of another game's room we don't know yet how many it takes; so far all take the same.
  const roomError = (texts: Texts, code: RoomErrorCode) => withNumber(texts.errors.room[code], pageGame.info.maxPlayers);

  const game: SiteGame = session ? (games[session.room.game.id] ?? { ...pageGame, screens: unknownGame }) : pageGame;
  // On the game's page they start loading at once, while the player types a name.
  const { value: screens, failed: screensFailed } = usePart(game.screens);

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
        const result: AnyEnterResult = await socket
          .timeout(TIMEOUT_MS)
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
              : roomError(getT(), result.error),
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
    const onState = (room: AnyRoom) =>
      setSession((current) => (current && current.room.code === room.code ? { ...current, room } : current));
    // Another game in the same room, with its own content to choose from.
    const onGame = ({ room, catalog }: { room: AnyRoom; catalog: unknown }) =>
      setSession((current) => (current && current.room.code === room.code ? { ...current, room, catalog } : current));
    const onRestarting = () => setRestarting(true);
    const onEnded = () => {
      replaced.current = true;
      setSession(null);
      setError(getT().connection.otherTab);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:state', onState);
    socket.on('room:game', onGame);
    socket.on('session:ended', onEnded);
    socket.on('server:restarting', onRestarting);
    if (socket.connected) onConnect();
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room:state', onState);
      socket.off('room:game', onGame);
      socket.off('session:ended', onEnded);
      socket.off('server:restarting', onRestarting);
    };
  }, []);

  // Another language chosen in a room: the game's content from the server follows.
  const serverLang = session?.lang;
  useEffect(() => {
    if (!connected || !serverLang || serverLang === lang) return;
    socket
      .timeout(TIMEOUT_MS)
      .emitWithAck('player:setLang', { lang })
      .then((result) => {
        if (!result.ok) return;
        setSession((current) => current && { ...current, catalog: result.catalog, lang });
      })
      .catch(() => undefined); // no answer: coming back to the room brings the language too
  }, [connected, serverLang, lang]);

  // Sounds: what has changed in the room since the last time.
  const heardRoom = useRef<AnyRoom | null>(null);
  const room = session?.room ?? null;
  const playerId = session?.playerId ?? '';
  useEffect(() => {
    const before = heardRoom.current;
    // A game can't read the room of another one: after a switch there is nothing to compare with.
    const switched = before && room && before.game.id !== room.game.id;
    const cue = switched ? null : screens?.cue(before, room, playerId);
    heardRoom.current = room;
    if (cue) playCue(cue);
  }, [screens, room, playerId]);

  // In a room, the screen stays on (a locked phone loses its connection).
  useWakeLock(session !== null);

  // The tab title names the room: handy with several tabs or in the app switcher.
  useEffect(() => {
    document.title = session ? `${game.name(t)} · ${session.room.code}` : game.name(t);
  }, [game, session, t]);

  // Keep the address bar in sync, so the lobby URL is the invite link.
  useEffect(() => {
    if (resumingCode) return;
    const path = session ? gameRoomPath(game.info, session.room.code) : game.info.path;
    if (window.location.pathname !== path) window.history.replaceState(null, '', path);
  }, [game, session, resumingCode]);

  async function enter(request: Promise<AnyEnterResult>) {
    setBusy(true);
    setError('');
    try {
      const result = await request;
      if (result.ok) {
        replaced.current = false;
        saveSession(sessionToSave(result));
        setSession(toSession(result, lang));
      } else {
        setError(roomError(t, result.error));
      }
    } catch {
      setError(t.errors.room.NO_RESPONSE);
    } finally {
      setBusy(false);
    }
  }

  // The other game arrives for everyone (us included) via 'room:game'.
  const setGame = (gameId: string): Promise<SetGameOutcome> =>
    answerOf(() => socket.timeout(TIMEOUT_MS).emitWithAck('room:setGame', { game: gameId }));

  // The new settings arrive for everyone (us included) via 'room:state'.
  const updateSettings = (patch: object): Promise<SettingsOutcome> =>
    answerOf(() => socket.timeout(TIMEOUT_MS).emitWithAck('room:updateSettings', patch));

  const addPack = (packId: string, ownerToken: string): Promise<SettingsOutcome> =>
    answerOf(() => socket.timeout(TIMEOUT_MS).emitWithAck('room:addPack', { packId, ownerToken }));

  async function pin(name: string): Promise<PinOutcome> {
    const result: PinOutcome = await answerOf(() =>
      socket.timeout(TIMEOUT_MS).emitWithAck('room:pin', { name, ownerToken: loadOwnerToken() ?? undefined }),
    );
    // The server issues a token to a browser that has none: keep it, it makes us the owner.
    if (result.ok) saveOwnerToken(result.ownerToken);
    return result;
  }

  const deleteCompany = (): Promise<DeleteCompanyOutcome> =>
    answerOf(() => socket.timeout(TIMEOUT_MS).emitWithAck('company:delete'));

  function leave() {
    socket.emit('room:leave');
    clearSession();
    setSession(null);
  }

  let screen;
  if (resumingCode && !session) {
    screen = <p className="muted hint">{t.connection.returning(resumingCode)} ⏳</p>;
  } else if (screensFailed || (session && !screens)) {
    screen = <PartStatus failed={screensFailed} />;
  } else if (session && screens && session.room.phase === 'playing') {
    screen = <screens.Playing room={session.room} playerId={session.playerId} sessionToken={session.sessionToken} connected={connected} onLeave={leave} />;
  } else if (session && screens && session.room.phase === 'results') {
    screen = <screens.Results room={session.room} playerId={session.playerId} sessionToken={session.sessionToken} connected={connected} onLeave={leave} />;
  } else if (session && screens) {
    screen = (
      <LobbyScreen
        games={Object.values(games)}
        game={game}
        screens={screens}
        room={session.room}
        playerId={session.playerId}
        catalog={session.catalog}
        onSetGame={setGame}
        onUpdateSettings={updateSettings}
        onAddPack={addPack}
        onPin={pin}
        onDeleteCompany={deleteCompany}
        onStart={startGame}
        onLeave={leave}
      />
    );
  } else {
    screen = (
      <HomeScreen
        title={game.name(t)}
        initialCode={codeFromUrl}
        busy={busy || !connected}
        error={error}
        onCreate={(name) => enter(socket.timeout(TIMEOUT_MS).emitWithAck('room:create', { name, game: game.info.id, lang }))}
        onJoin={(code, name) =>
          // The owner token makes the company's owner its host (it goes to our server only).
          enter(socket.timeout(TIMEOUT_MS).emitWithAck('room:join', { code, name, lang, ownerToken: loadOwnerToken() ?? undefined }))
        }
      />
    );
  }

  const isWriting = session?.room.phase === 'playing' && (screens?.isWriting?.(session.room) ?? false);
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
      <fieldset className="screen" disabled={!connected && !isWriting}>
        {screen}
      </fieldset>
      {/* Outside the fieldset: the rules open even without a connection. */}
      <button type="button" className="corner-btn" aria-label={t.rules.title} onClick={() => setShowRules(true)}>
        ?
      </button>
      {showRules && screens && <HowToPlay {...screens.rules(t, room)} onClose={() => setShowRules(false)} />}
    </main>
  );
}
