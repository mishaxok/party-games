import { useState } from 'react';
import { MIN_PLAYERS, type RoomView, type RoundOutcome, type SpyMode } from '@party/shared';
import type { GameActions } from './actions';
import { StatsLink } from './StatsLink';
import { GAME_ERROR_TEXT, type GameOutcome } from './errors';

interface Props {
  room: RoomView;
  playerId: string;
  actions: GameActions;
  onLeave: () => void;
}

function explain(outcome: RoundOutcome, mode: SpyMode): string {
  const what = mode === 'words' ? 'слово' : 'локацию';
  switch (outcome.kind) {
    case 'spy-caught':
      return 'Большинство вычислило шпиона';
    case 'wrong-accusation':
      return `Обвинили мирного игрока — ${outcome.accusedName}`;
    case 'spy-guessed':
      return `Шпион угадал ${what}: «${outcome.guess}»`;
    case 'spy-missed':
      return `Шпион ошибся и назвал «${outcome.guess}»`;
    case 'no-decision':
      return 'Шпиона так и не вычислили';
  }
}

export function ResultsScreen({ room, playerId, actions, onLeave }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const result = room.result;
  if (!result) return null;

  const isHost = room.players.some((p) => p.id === playerId && p.isHost);
  const iPlayed = result.votes.some((v) => v.voterId === playerId);
  const iWasSpy = result.spyId === playerId;
  const myTeamWon = (result.winner === 'spy') === iWasSpy;
  const missing = MIN_PLAYERS - room.players.length;

  async function run(action: () => Promise<GameOutcome>) {
    setBusy(true);
    setError('');
    const outcome = await action();
    if (!outcome.ok) setError(GAME_ERROR_TEXT[outcome.error]);
    setBusy(false);
  }

  return (
    <>
      <p className="muted round-label">Итоги раунда {result.roundNumber}</p>

      <div className={`result-banner ${result.winner}`}>
        <p className="result-title">{result.winner === 'spy' ? 'Шпион победил 🕵️' : 'Мирные победили 🎉'}</p>
        <p>{explain(result.outcome, result.mode)}</p>
      </div>

      {iPlayed && (
        <p className="result-personal">
          {myTeamWon ? 'Твоя команда победила! 🏆' : 'Твоя команда проиграла 😔'}
        </p>
      )}

      <div className="card result-facts">
        <p>
          <span className="muted">Шпион: </span>
          <b>{result.spyName}</b>
          {iWasSpy && <span className="muted"> (ты)</span>}
        </p>
        <p>
          <span className="muted">{result.mode === 'words' ? 'Слово: ' : 'Локация: '}</span>
          <b>{result.location}</b>
        </p>
      </div>

      <h2>Кто за кого голосовал</h2>
      <ul className="players">
        {result.votes.map((v) => (
          <li key={v.voterId}>
            <span>
              {v.voterName}
              {v.voterId === playerId && <span className="muted"> (ты)</span>}
              {v.voterId === result.spyId && <span title="Шпион"> 🕵️</span>}
            </span>
            <span className={v.suspectName === result.spyName ? 'vote-right' : 'muted'}>
              {v.suspectName ? `→ ${v.suspectName}` : 'не голосовал(а)'}
            </span>
          </li>
        ))}
      </ul>

      {isHost ? (
        <>
          <button
            type="button"
            className="primary"
            disabled={busy || missing > 0}
            onClick={() => void run(actions.start)}
          >
            Ещё раунд
          </button>
          {missing > 0 && <p className="muted hint">Для нового раунда нужно ещё игроков: {missing}</p>}
          <button type="button" disabled={busy} onClick={() => void run(actions.toLobby)}>
            В лобби — сменить настройки
          </button>
        </>
      ) : (
        <p className="muted hint">Ждём, пока хост начнёт новый раунд</p>
      )}
      {error && <p className="error">{error}</p>}

      <StatsLink room={room} />

      <button type="button" onClick={onLeave}>
        Выйти из комнаты
      </button>
    </>
  );
}
