import { useState } from 'react';
import { MAX_PLAYERS, MIN_PLAYERS, type RoomView } from '@party/shared';

interface Props {
  room: RoomView;
  playerId: string;
  onLeave: () => void;
}

export function LobbyScreen({ room, playerId, onLeave }: Props) {
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}/spy/${room.code}`;
  const missing = MIN_PLAYERS - room.players.length;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be unavailable (e.g. plain http): the link is visible anyway.
    }
  }

  return (
    <>
      <p className="muted">Код комнаты</p>
      <p className="room-code">{room.code}</p>

      <button type="button" className="link-button" onClick={copyLink}>
        {copied ? 'Ссылка скопирована ✅' : link}
      </button>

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

      <p className="muted">
        {missing > 0 ? `Ждём ещё игроков: минимум ${missing}` : 'Можно начинать — скоро здесь будет кнопка старта'}
      </p>

      <button type="button" onClick={onLeave}>
        Выйти из комнаты
      </button>
    </>
  );
}
