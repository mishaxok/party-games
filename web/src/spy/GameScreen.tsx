import { useEffect, useRef, useState } from 'react';
import type { Card, RoomView } from '@party/shared';
import type { GameActions } from './actions';
import { GAME_ERROR_TEXT, type GameOutcome } from './errors';
import { GuessSheet } from './GuessSheet';
import { plural, VOTES } from './plural';
import { RevealCard } from './RevealCard';
import { RoundTimer } from './RoundTimer';
import { OnlinePanel } from './OnlinePanel';
import { TurnPanel } from './TurnPanel';

interface Props {
  room: RoomView;
  playerId: string;
  actions: GameActions;
  onLeave: () => void;
}

export function CardFace({ card }: { card: Card }) {
  if (card.isSpy) {
    // What the spy is told depends on the difficulty (spyHint): a category, a list, both, or nothing.
    const words = card.mode === 'words';
    return (
      <>
        <p className="card-title">Ты шпион 🕵️</p>
        <p className="muted">{words ? 'Все знают слово, кроме тебя.' : 'Все знают, где вы, кроме тебя.'}</p>
        {card.category !== null && (
          <>
            <p className="muted">Категория</p>
            <p className="card-role">{card.category}</p>
          </>
        )}
        {card.choices !== null ? (
          <>
            <p className="muted">{words ? 'Возможные слова:' : 'Возможные локации:'}</p>
            <ul className="location-grid">
              {card.choices.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          </>
        ) : (
          card.category === null && <p className="muted">Подсказок нет — слушай вопросы и ответы.</p>
        )}
      </>
    );
  }
  if (card.mode === 'words') {
    return (
      <>
        <p className="muted">Слово</p>
        <p className="card-title">{card.word}</p>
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

export function GameScreen({ room, playerId, actions, onLeave }: Props) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [guessing, setGuessing] = useState(false);
  const errorTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(errorTimer.current), []);

  const isHost = room.players.some((p) => p.id === playerId && p.isHost);
  const round = room.round;
  const myVote = round?.votes[playerId] ?? null;
  const voteCount = (id: string) => Object.values(round?.votes ?? {}).filter((s) => s === id).length;

  function showError(text: string) {
    setError(text);
    clearTimeout(errorTimer.current);
    errorTimer.current = setTimeout(() => setError(''), 4000);
  }

  async function run(action: () => Promise<GameOutcome>): Promise<GameOutcome> {
    setBusy(true);
    setError('');
    const result = await action();
    if (!result.ok) showError(GAME_ERROR_TEXT[result.error]);
    setBusy(false);
    return result;
  }

  function vote(suspectId: string, name: string) {
    if (myVote === suspectId) return run(() => actions.vote(null)); // tap again = take the vote back
    const question = `Голосуешь за то, что шпион — ${name}?\nЕсли наберётся большинство, раунд закончится.`;
    if (window.confirm(question)) return run(() => actions.vote(suspectId));
  }

  function openGuess() {
    // Everyone has this button, so a peek at someone's screen gives nothing away.
    if (!room.card?.isSpy) return showError(GAME_ERROR_TEXT.NOT_SPY);
    setGuessing(true);
  }

  async function guess(answer: string) {
    if (!window.confirm(`Назвать «${answer}»? Попытка одна.`)) return;
    setGuessing(false);
    await run(() => actions.guess(answer));
  }

  function endRound() {
    const question = 'Закончить раунд без решения?\nШпиона не вычислили — значит, он победил.';
    if (window.confirm(question)) void run(actions.end);
  }

  return (
    <>
      <p className="muted round-label">Раунд {room.roundNumber}</p>
      {round && <RoundTimer round={round} />}

      {round && !room.settings.online && (
        <TurnPanel
          round={round}
          players={room.players}
          playerId={playerId}
          busy={busy}
          onAsk={(targetId) => void run(() => actions.ask(targetId))}
        />
      )}

      {room.card ? (
        // key: a new round always starts with a closed card.
        <RevealCard key={room.roundNumber}>
          <CardFace card={room.card} />
        </RevealCard>
      ) : (
        <p className="error">Карточка не пришла — попроси хоста начать раунд заново</p>
      )}

      <p className="muted hint">Не показывай карточку другим.</p>

      {round && room.settings.online && (
        <OnlinePanel
          round={round}
          players={room.players}
          playerId={playerId}
          busy={busy}
          onQuestion={(targetId, text) => run(() => actions.question(targetId, text))}
          onAnswer={(text) => run(() => actions.answer(text))}
        />
      )}

      <h2>Кто шпион?</h2>
      {round && (
        <p className="muted vote-hint">
          Чтобы обвинить, нужно {round.votesNeeded} {plural(round.votesNeeded, VOTES)} из {room.players.length}.
          Нажми ещё раз, чтобы забрать голос.
        </p>
      )}
      <ul className="players">
        {room.players.map((p) => {
          const count = voteCount(p.id);
          const isMe = p.id === playerId;
          return (
            <li key={p.id}>
              <span className={p.connected ? '' : 'offline'}>
                {p.name}
                {isMe && <span className="muted"> (ты)</span>}
                {!p.connected && <span title="Нет связи — место сохранено"> 📵</span>}{' '}
                {p.id === round?.askerId && <span title="Сейчас спрашивает">🎤</span>}
                {p.isHost && <span title="Хост">👑</span>}
              </span>
              <span className="vote-cell">
                {count > 0 && (
                  <span className="badge" title={`${count} ${plural(count, VOTES)}`}>
                    🗳 {count}
                  </span>
                )}
                {!isMe && (
                  <button
                    type="button"
                    className={`vote-btn ${myVote === p.id ? 'selected' : ''}`}
                    disabled={busy}
                    aria-pressed={myVote === p.id}
                    onClick={() => vote(p.id, p.name)}
                  >
                    {myVote === p.id ? 'Мой голос ✓' : 'Шпион?'}
                  </button>
                )}
              </span>
            </li>
          );
        })}
      </ul>

      <button type="button" disabled={busy} onClick={openGuess}>
        {room.settings.mode === 'words' ? '🕵️ Я шпион — назвать слово' : '🕵️ Я шпион — назвать локацию'}
      </button>

      {isHost && (
        <button type="button" disabled={busy} onClick={endRound}>
          Закончить раунд без решения
        </button>
      )}
      {error && <p className="error">{error}</p>}

      <button type="button" onClick={onLeave}>
        Выйти из комнаты
      </button>

      {guessing && room.card?.isSpy && (
        <GuessSheet
          card={room.card}
          busy={busy}
          onGuess={(location) => void guess(location)}
          onClose={() => setGuessing(false)}
        />
      )}
    </>
  );
}
