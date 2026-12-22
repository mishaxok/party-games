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
import {
  GAME_ERROR_TEXT,
  type DeleteCompanyOutcome,
  type GameOutcome,
  type PinOutcome,
  type SettingsOutcome,
} from './errors';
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
    if (!result.ok) setStartError(GAME_ERROR_TEXT[result.error]);
    setStarting(false);
  }

  async function share() {
    // Phones: native share sheet (Telegram, WhatsApp…). Desktop: copy to clipboard.
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Шпион', text: `Заходи в комнату ${room.code}`, url: link });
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
      <p className="muted">{room.company ? 'Код компании — он не меняется' : 'Код комнаты'}</p>
      <p className="room-code">{room.code}</p>

      <div className="qr">
        {/* Always dark-on-white: phone cameras read inverted QR codes poorly. */}
        <QRCodeSVG
          value={link}
          level="M"
          marginSize={2}
          bgColor="#ffffff"
          fgColor="#000000"
          title={`QR-код для входа в комнату ${room.code}`}
        />
      </div>
      <p className="muted hint">Наведи камеру телефона, чтобы войти</p>

      <button type="button" className="primary" onClick={share}>
        {shareStatus === 'copied'
          ? 'Ссылка скопирована ✅'
          : shareStatus === 'failed'
            ? 'Не получилось — скопируй ссылку ниже'
            : 'Поделиться ссылкой'}
      </button>
      <p className="link-text">{link}</p>

      <h2>
        Игроки ({room.players.length}/{MAX_PLAYERS})
      </h2>
      <ul className="players">
        {room.players.map((p) => (
          <li key={p.id}>
            <span className={p.connected ? '' : 'offline'}>
              {p.name}
              {p.id === playerId && <span className="muted"> (ты)</span>}
              {!p.connected && <span title="Нет связи — место сохранено"> 📵</span>}
            </span>
            {p.isHost && <span title="Хост">👑</span>}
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
            {room.roundNumber > 0 ? 'Начать новый раунд' : 'Начать раунд'}
          </button>
        )}
        <p className="muted hint">
          {missing > 0
            ? `Ждём ещё игроков: минимум ${missing}`
            : isHost
              ? 'Все в сборе? Жми «Начать»'
              : 'Ждём, пока хост начнёт раунд'}
        </p>
        {startError && <p className="error">{startError}</p>}
      </div>

      <button type="button" onClick={onLeave}>
        Выйти из комнаты
      </button>
    </>
  );
}
