import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  spyRoomPath,
  type LocationSetInfo,
  type RoomSettings,
  type RoomView,
} from '@party/shared';
import type { SettingsOutcome } from './errors';
import { SettingsPanel } from './SettingsPanel';

interface Props {
  room: RoomView;
  playerId: string;
  locationSets: LocationSetInfo[];
  onUpdateSettings: (patch: Partial<RoomSettings>) => Promise<SettingsOutcome>;
  onLeave: () => void;
}

type ShareStatus = 'idle' | 'copied' | 'failed';

export function LobbyScreen({ room, playerId, locationSets, onUpdateSettings, onLeave }: Props) {
  const link = `${window.location.origin}${spyRoomPath(room.code)}`;
  const missing = MIN_PLAYERS - room.players.length;
  const isHost = room.players.some((p) => p.id === playerId && p.isHost);
  const [shareStatus, setShareStatus] = useState<ShareStatus>('idle');
  const resetTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(resetTimer.current), []);

  function showStatus(status: ShareStatus) {
    setShareStatus(status);
    clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setShareStatus('idle'), 2000);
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
      <p className="muted">Код комнаты</p>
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
            <span>
              {p.name}
              {p.id === playerId && <span className="muted"> (ты)</span>}
            </span>
            {p.isHost && <span title="Хост">👑</span>}
          </li>
        ))}
      </ul>

      <SettingsPanel
        settings={room.settings}
        locationSets={locationSets}
        isHost={isHost}
        onUpdate={onUpdateSettings}
      />

      <p className="muted">
        {missing > 0 ? `Ждём ещё игроков: минимум ${missing}` : 'Можно начинать — скоро здесь будет кнопка старта'}
      </p>

      <button type="button" onClick={onLeave}>
        Выйти из комнаты
      </button>
    </>
  );
}
