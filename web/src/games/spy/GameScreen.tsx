import { useEffect, useRef, useState } from 'react';
import type { Card, RoomView } from '@party/shared';
import { gameError, type GameActions, type GameOutcome } from './actions';
import { GuessSheet } from './GuessSheet';
import { LastChance } from './LastChance';
import { useT } from '../../i18n';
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
  const t = useT();
  if (card.isSpy) {
    // What the spy is told depends on the difficulty (spyHint): a category, a list, both, or nothing.
    return (
      <>
        <p className="card-title">{t.card.spy} 🕵️</p>
        <p className="muted">{t.card.spyAbout[card.mode]}</p>
        {card.category !== null && (
          <>
            <p className="muted">{t.category}</p>
            <p className="card-role">{card.category}</p>
          </>
        )}
        {card.choices !== null ? (
          <>
            <p className="muted">{t.card.choices[card.mode]}</p>
            <ul className="location-grid">
              {card.choices.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          </>
        ) : (
          card.category === null && <p className="muted">{t.card.noHints}</p>
        )}
      </>
    );
  }
  if (card.mode === 'words') {
    return (
      <>
        <p className="muted">{t.word}</p>
        <p className="card-title">{card.word}</p>
      </>
    );
  }
  return (
    <>
      <p className="muted">{t.location}</p>
      <p className="card-title">{card.location}</p>
      <p className="muted">{t.card.role}</p>
      <p className="card-role">{card.role}</p>
    </>
  );
}

export function GameScreen({ room, playerId, actions, onLeave }: Props) {
  const t = useT();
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
    if (!result.ok) showError(gameError(t, result.error));
    setBusy(false);
    return result;
  }

  function vote(suspectId: string, name: string) {
    if (myVote === suspectId) return run(() => actions.vote(null)); // tap again = take the vote back
    const question = t.game.confirmVote(name);
    if (window.confirm(question)) return run(() => actions.vote(suspectId));
  }

  function openGuess() {
    // Everyone has this button, so a peek at someone's screen gives nothing away.
    if (!room.card?.isSpy) return showError(t.errors.game.NOT_SPY);
    setGuessing(true);
  }

  async function guess(answer: string) {
    if (!window.confirm(t.game.confirmGuess(answer))) return;
    setGuessing(false);
    await run(() => actions.guess(answer));
  }

  function endRound() {
    if (window.confirm(round?.lastChance ? t.lastChance.confirmEnd : t.game.confirmEnd)) void run(actions.end);
  }

  if (round?.lastChance) {
    return (
      <>
        <p className="muted round-label">{t.game.round(room.roundNumber)}</p>
        <LastChance
          lastChance={round.lastChance}
          mode={room.settings.mode}
          card={room.card}
          busy={busy}
          onGuess={(answer) => void guess(answer)}
        />
        {room.card && !room.card.isSpy && (
          <RevealCard>
            <CardFace card={room.card} />
          </RevealCard>
        )}
        {isHost && (
          <button type="button" disabled={busy} onClick={endRound}>
            {t.lastChance.end}
          </button>
        )}
        {error && <p className="error">{error}</p>}
        <button type="button" onClick={onLeave}>
          {t.leaveRoom}
        </button>
      </>
    );
  }

  return (
    <>
      <p className="muted round-label">{t.game.round(room.roundNumber)}</p>
      {round && <RoundTimer endsAt={round.endsAt} durationMs={round.durationMs} upHint={t.game.discuss} />}

      {round && !room.settings.online && (
        <TurnPanel
          round={round}
          players={room.players}
          playerId={playerId}
          busy={busy}
          onAsk={(targetId) => void run(() => actions.ask(targetId))}
          onAsked={() => void run(actions.asked)}
          onUnask={() => void run(actions.unask)}
        />
      )}

      {room.card ? (
        // key: a new round always starts with a closed card.
        <RevealCard key={room.roundNumber}>
          <CardFace card={room.card} />
        </RevealCard>
      ) : (
        <p className="error">{t.card.missing}</p>
      )}

      <p className="muted hint">{t.card.secret}</p>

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

      <h2>{t.game.whoIsSpy}</h2>
      {round && (
        <p className="muted vote-hint">{t.game.voteHint(round.votesNeeded, room.players.length)}</p>
      )}
      <ul className="players">
        {room.players.map((p) => {
          const count = voteCount(p.id);
          const isMe = p.id === playerId;
          return (
            <li key={p.id}>
              <span className={p.connected ? '' : 'offline'}>
                {p.name}
                {isMe && <span className="muted"> {t.you}</span>}
                {!p.connected && <span title={t.offlinePlace}> 📵</span>}{' '}
                {p.id === round?.askerId && <span title={t.game.asksNow}>🎤</span>}
                {p.id === round?.askingId && <span title={t.game.askedNow}>👂</span>}
                {p.isHost && <span title={t.host}>👑</span>}
              </span>
              <span className="vote-cell">
                {count > 0 && (
                  <span className="badge" title={t.game.votes(count)}>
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
                    {myVote === p.id ? t.game.myVote : t.game.vote}
                  </button>
                )}
              </span>
            </li>
          );
        })}
      </ul>

      <button type="button" disabled={busy} onClick={openGuess}>
        🕵️ {t.game.guess[room.settings.mode]}
      </button>

      {isHost && (
        <button type="button" disabled={busy} onClick={endRound}>
          {t.game.end}
        </button>
      )}
      {error && <p className="error">{error}</p>}

      <button type="button" onClick={onLeave}>
        {t.leaveRoom}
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
