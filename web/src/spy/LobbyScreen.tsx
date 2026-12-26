import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  spyRoomPath,
  type LocationSetInfo,
  type RoomSettings,
  type RoomView,
  type WordSetInfo,
} from '@party/shared';
import { CompanyPanel } from './CompanyPanel';
import type { DeleteCompanyOutcome, GameOutcome, PinOutcome, SettingsOutcome } from './errors';
import { useT } from '../i18n';
import { SettingsPanel } from './SettingsPanel';
import { StatsLink } from './StatsLink';

interface Props {
  room: RoomView;
  playerId: string;
  locationSets: LocationSetInfo[];
  wordSets: WordSetInfo[];
  onUpdateSettings: (patch: Partial<RoomSettings>) => Promise<SettingsOutcome>;
  onAddPack: (packId: string, ownerToken: string) => Promise<SettingsOutcome>;
  onPin: (name: string) => Promise<PinOutcome>;
  onDeleteCompany: () => Promise<DeleteCompanyOutcome>;
  onStartRound: () => Promise<GameOutcome>;
  onLeave: () => void;
}

type ShareStatus = 'idle' | 'copied' | 'failed';

export function LobbyScreen({
  room,
  playerId,
  locationSets,
  wordSets,
  onUpdateSettings,
  onAddPack,
  onPin,
  onDeleteCompany,
  onStartRound,
  onLeave,
}: Props) {
  const t = useT();
  const link = `${window.location.origin}${spyRoomPath(room.code)}`;
  const missing = MIN_PLAYERS - room.players.length;
  const isHost = room.players.some((p) => p.id === playerId && p.isHost);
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

  async function startRound() {
    setStarting(true);
    setStartError('');
    const result = await onStartRound();
    // On success the room switches to the game screen by itself ('room:state').
    if (!result.ok) setStartError(t.errors.game[result.error]);
    setStarting(false);
  }

  async function share() {
    // Phones: native share sheet (Telegram, WhatsApp…). Desktop: copy to clipboard.
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: t.spy, text: t.lobby.invite(room.code), url: link });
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
      <StatsLink room={room} />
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
        {t.lobby.players} ({room.players.length}/{MAX_PLAYERS})
      </h2>
      <ul className="players">
        {room.players.map((p) => (
          <li key={p.id}>
            <span className={p.connected ? '' : 'offline'}>
              {p.name}
              {p.id === playerId && <span className="muted"> {t.you}</span>}
              {!p.connected && <span title={t.offlinePlace}> 📵</span>}
            </span>
            {p.isHost && <span title={t.host}>👑</span>}
          </li>
        ))}
      </ul>

      <SettingsPanel
        settings={room.settings}
        locationSets={locationSets}
        wordSets={wordSets}
        customSets={room.customSets}
        customWordSets={room.customWordSets}
        isHost={isHost}
        onUpdate={onUpdateSettings}
        onAddPack={onAddPack}
      />

      <CompanyPanel
        code={room.code}
        company={room.company}
        isHost={isHost}
        onPin={onPin}
        onDelete={onDeleteCompany}
      />

      {/* Always within thumb reach: the host doesn't have to scroll past the QR and settings. */}
      <div className="action-bar">
        {isHost && (
          <button type="button" className="primary" disabled={missing > 0 || starting} onClick={startRound}>
            {room.roundNumber > 0 ? t.lobby.startNew : t.lobby.start}
          </button>
        )}
        <p className="muted hint">
          {missing > 0
            ? t.lobby.waitPlayers(missing)
            : isHost
              ? t.lobby.ready
              : t.lobby.waitHost}
        </p>
        {startError && <p className="error">{startError}</p>}
      </div>

      <button type="button" onClick={onLeave}>
        {t.leaveRoom}
      </button>
    </>
  );
}
