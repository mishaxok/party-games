import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { gameRoomPath } from '@party/shared';
import { CompanyPanel } from './CompanyPanel';
import { GamePicker } from './GamePicker';
import type { AnyGameScreens, AnyRoom, SiteGame } from './game';
import type { DeleteCompanyOutcome, MoveOutcome, PinOutcome, SetGameOutcome, SettingsOutcome } from './outcomes';
import { useT } from '../i18n';
import { StatsLink } from './StatsLink';

interface Props {
  /** Every game of the site: the host chooses one of them. */
  games: readonly SiteGame[];
  game: SiteGame;
  screens: AnyGameScreens;
  room: AnyRoom;
  playerId: string;
  /** The game's built-in content, for its settings. */
  catalog: unknown;
  onSetGame: (gameId: string) => Promise<SetGameOutcome>;
  onUpdateSettings: (patch: object) => Promise<SettingsOutcome>;
  onAddPack: (packId: string, ownerToken: string) => Promise<SettingsOutcome>;
  onPin: (name: string) => Promise<PinOutcome>;
  onDeleteCompany: () => Promise<DeleteCompanyOutcome>;
  onStart: () => Promise<MoveOutcome<string>>;
  onLeave: () => void;
}

type ShareStatus = 'idle' | 'copied' | 'failed';

/** The lobby of any game: the invite, the players, the company. The settings in the middle are the game's. */
export function LobbyScreen({
  games,
  game,
  screens,
  room,
  playerId,
  catalog,
  onSetGame,
  onUpdateSettings,
  onAddPack,
  onPin,
  onDeleteCompany,
  onStart,
  onLeave,
}: Props) {
  const t = useT();
  const link = `${window.location.origin}${gameRoomPath(game.info, room.code)}`;
  const missing = (screens.minPlayers?.(room) ?? game.info.minPlayers) - room.players.length;
  const isHost = room.players.some((p) => p.id === playerId && p.isHost);
  const hint = screens.startHint(t, room, isHost);
  const [shareStatus, setShareStatus] = useState<ShareStatus>('idle');
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState('');
  const resetTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(resetTimer.current), []);

  function showStatus(status: ShareStatus) {
    setShareStatus(status);
    clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setShareStatus('idle'), 2000);
  }

  async function start() {
    setStarting(true);
    setStartError('');
    const result = await onStart();
    // On success the room switches to the game screen by itself ('room:state').
    if (!result.ok) setStartError(screens.errorText(t, result.error));
    setStarting(false);
  }

  function setGame(gameId: string) {
    setStartError(''); // why the other game could not start
    return onSetGame(gameId);
  }

  async function share() {
    // Phones: native share sheet (Telegram, WhatsApp…). Desktop: copy to clipboard.
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: game.name(t), text: t.lobby.invite(room.code), url: link });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return; // user closed the sheet
      }
    }
    try {
      await navigator.clipboard.writeText(link);
      showStatus('copied');
    } catch {
      showStatus('failed');
    }
  }

  return (
    <>
      {room.company && <p className="company-name">🏠 {room.company.name}</p>}
      <StatsLink game={game.info} room={room} />
      <p className="muted">{room.company ? t.lobby.companyCode : t.lobby.code}</p>
      <p className="room-code">{room.code}</p>

      <div className="qr">
        {/* Always dark-on-white: phone cameras read inverted QR codes poorly. */}
        <QRCodeSVG
          value={link}
          level="M"
          marginSize={2}
          bgColor="#ffffff"
          fgColor="#000000"
          title={t.lobby.qr(room.code)}
        />
      </div>
      <p className="muted hint">{t.lobby.scan}</p>

      <button type="button" className="primary" onClick={share}>
        {shareStatus === 'copied'
          ? t.lobby.shareCopied
          : shareStatus === 'failed'
            ? t.lobby.shareFailed
            : t.lobby.share}
      </button>
      <p className="link-text">{link}</p>

      <h2>
        {t.lobby.players} ({room.players.length}/{game.info.maxPlayers})
      </h2>
      <ul className="players">
        {room.players.map((p) => (
          <li key={p.id}>
            <span className={p.connected ? '' : 'offline'}>
              {screens.PlayerIcon && <screens.PlayerIcon room={room} playerId={p.id} />}
              {p.name}
              {p.id === playerId && <span className="muted"> {t.you}</span>}
              {!p.connected && <span title={t.offlinePlace}> 📵</span>}
            </span>
            {p.isHost && <span title={t.host}>👑</span>}
          </li>
        ))}
      </ul>

      {/* A company's room keeps its game: the server remembers the settings of one game only. */}
      <GamePicker games={games} current={game} canChoose={isHost && !room.company} onChoose={setGame} />

      <screens.LobbySettings
        room={room}
        catalog={catalog}
        isHost={isHost}
        onUpdate={onUpdateSettings}
        onAddPack={onAddPack}
      />

      {game.info.companies && (
        <CompanyPanel
          code={room.code}
          company={room.company}
          isHost={isHost}
          onPin={onPin}
          onDelete={onDeleteCompany}
        />
      )}

      {/* Always within thumb reach: the host doesn't have to scroll past the QR and settings. */}
      <div className="action-bar">
        {isHost && (
          <button type="button" className="primary" disabled={missing > 0 || hint.blocked || starting} onClick={start}>
            {screens.startLabel(t, room)}
          </button>
        )}
        <p className="muted hint">
          {missing > 0 ? t.lobby.waitPlayers(missing) : hint.text}
        </p>
        {startError && <p className="error">{startError}</p>}
      </div>

      <button type="button" onClick={onLeave}>
        {t.leaveRoom}
      </button>
    </>
  );
}
