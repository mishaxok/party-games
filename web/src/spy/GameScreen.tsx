import { useState } from 'react';
import type { Card, RoomView } from '@party/shared';
import { GAME_ERROR_TEXT, type GameOutcome } from './errors';
import { RevealCard } from './RevealCard';
import { RoundTimer } from './RoundTimer';

interface Props {
  room: RoomView;
  playerId: string;
  onEndRound: () => Promise<GameOutcome>;
  onLeave: () => void;
}

export function CardFace({ card }: { card: Card }) {
  if (card.isSpy) {
    return (
      <>
        <p className="card-title">Ты шпион 🕵️</p>
        <p className="muted">Угадай локацию. Возможные варианты:</p>
        <ul className="location-grid">
          {card.locations.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      </>
    );
  }
  return (
    <>
      <p className="muted">Локация</p>
      <p className="card-title">{card.location}</p>
      <p className="muted">Твоя роль</p>
      <p className="card-role">{card.role}</p>
    </>
  );
}

export function GameScreen({ room, playerId, onEndRound, onLeave }: Props) {
  const [error, setError] = useState('');
  const isHost = room.players.some((p) => p.id === playerId && p.isHost);
  const firstAsker = room.players.find((p) => p.id === room.round?.firstAskerId);

  async function endRound() {
    if (!window.confirm('Закончить раунд для всех?')) return;
    setError('');
    const result = await onEndRound();
    if (!result.ok) setError(GAME_ERROR_TEXT[result.error]);
  }

  return (
    <>
      <p className="muted round-label">Раунд {room.roundNumber}</p>
      {room.round && <RoundTimer round={room.round} />}

      {firstAsker && (
        <p className={`first-asker ${firstAsker.id === playerId ? 'me' : ''}`}>
          {firstAsker.id === playerId ? (
            'Ты спрашиваешь первым! 🎤'
          ) : (
            <>
              Первым спрашивает: <b>{firstAsker.name}</b>
            </>
          )}
        </p>
      )}

      {room.card ? (
        // key: a new round always starts with a closed card.
        <RevealCard key={room.roundNumber}>
          <CardFace card={room.card} />
        </RevealCard>
      ) : (
        <p className="error">Карточка не пришла — попроси хоста начать раунд заново</p>
      )}

      <p className="muted hint">Не показывай карточку другим. Задавайте друг другу вопросы по очереди.</p>

      <h2>Игроки ({room.players.length})</h2>
      <ul className="players">
        {room.players.map((p) => (
          <li key={p.id}>
            <span>
              {p.name}
              {p.id === playerId && <span className="muted"> (ты)</span>}
            </span>
            <span>
              {p.id === firstAsker?.id && <span title="Спрашивает первым">❓</span>}
              {p.isHost && <span title="Хост">👑</span>}
            </span>
          </li>
        ))}
      </ul>

      {isHost && (
        <button type="button" onClick={endRound}>
          Закончить раунд
        </button>
      )}
      {error && <p className="error">{error}</p>}

      <button type="button" onClick={onLeave}>
        Выйти из комнаты
      </button>
    </>
  );
}
