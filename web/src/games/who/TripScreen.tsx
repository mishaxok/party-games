import { useState } from 'react';
import type { WhoAction, WhoRoomView, WhoTrip } from '@party/shared';
import { useT } from '../../i18n';
import { formatRemaining } from '../../room/clock';
import type { GameScreenProps } from '../../room/game';
import { act, useMoves } from './actions';
import { CardChoice, CardReveal, MyPoints } from './Cards';
import { PointsTable } from './PointsTable';
import { StepTimer } from './StepTimer';
import { useWhoTexts } from './texts';
import { useNow } from './useNow';

export function TripScreen({ room, playerId, onLeave }: GameScreenProps<WhoRoomView>) {
  const t = useT();
  const { trip } = room.game;
  if (!trip) return null;
  const isHost = room.players.some((p) => p.id === playerId && p.isHost);
  return (
    <>
      {/* key: a new step begins without the errors of the last one. */}
      <Step key={trip.step.id} trip={trip} playerId={playerId} isHost={isHost} />
      <button type="button" onClick={onLeave}>
        {t.leaveRoom}
      </button>
    </>
  );
}

function Step({ trip, playerId, isHost }: { trip: WhoTrip; playerId: string; isHost: boolean }) {
  const text = useWhoTexts().game;
  const now = useNow();
  const { busy, error, run } = useMoves();
  const { stop, step, card, names, intro, endsWithoutPlayersAt } = trip;

  // The joker goes with the answer: until there is one, only this phone knows of it.
  const [joker, setJoker] = useState(card?.joker?.mine ?? false);

  const send = (action: WhoAction) => void run(() => act(action));
  const answer = (value: string | number, withJoker: boolean) => send({ type: 'answer', step: step.id, answer: value, joker: withJoker });
  function toggleJoker() {
    setJoker(!joker);
    if (card && card.mine !== null) answer(card.mine, !joker);
  }
  const canSwap = step.kind === 'choice' && card !== null && card.swapUntil !== null && now < card.swapUntil;
  const canGoOn = isHost || (step.nextForAllAt !== null && now >= step.nextForAllAt);

  return (
    <>
      <p className="muted trip-place">
        {text.stop(stop.number, stop.total)}
        <br />
        {stop.title}
      </p>
      {endsWithoutPlayersAt !== null && (
        <p className="banner" role="status">
          {text.fewPlayers(formatRemaining(endsWithoutPlayersAt - now))}
        </p>
      )}

      {step.kind === 'intro' && (
        <div className="card trip-text">
          <h2>{stop.title}</h2>
          <p>{intro}</p>
          {stop.double && <p className="muted">{text.double}</p>}
        </div>
      )}

      {step.kind === 'table' && (
        <div className="card trip-text">
          <h2>{text.stopOver}</h2>
          <p>{text.stopOverAbout}</p>
        </div>
      )}
      {trip.table && <PointsTable rows={trip.table} playerId={playerId} withGained />}

      {card && (
        <>
          <StepTimer step={step} now={now} />
          <div className="card trip-text">
            <p className="muted">{text.card(card.number, card.total)}</p>
            <p className="trip-question">{card.text}</p>
          </div>
        </>
      )}
      {card && step.kind === 'choice' && (
        <>
          {card.swapped && <p className="muted hint">{text.swapped}</p>}
          <CardChoice
            card={card}
            names={names}
            playerId={playerId}
            busy={busy}
            onAnswer={(value) => answer(value, joker && card.joker !== null)}
          />
          <p className="round-label" role="status">
            {text.answered(card.answered.count, card.answered.total)}
          </p>
          {card.mine !== null && <p className="muted hint">{text.canChange}</p>}
          {card.joker && (
            <>
              <button
                type="button"
                className={joker ? 'primary' : ''}
                aria-pressed={joker}
                disabled={busy || card.joker.left === 0}
                onClick={toggleJoker}
              >
                🃏 {text.joker(card.joker.left)}
              </button>
              {card.joker.left > 0 && <p className="muted hint">{joker && card.mine === null ? text.jokerWaits : text.jokerHint}</p>}
            </>
          )}
          {canSwap && (
            <>
              <button type="button" disabled={busy} onClick={() => send({ type: 'swap', step: step.id })}>
                🔄 {text.swap}
              </button>
              <p className="muted hint">{text.swapHint}</p>
            </>
          )}
        </>
      )}
      {card && step.kind === 'reveal' && (
        <>
          <CardReveal card={card} names={names} />
          <MyPoints card={card} playerId={playerId} />
        </>
      )}

      {step.kind !== 'choice' &&
        (canGoOn ? (
          <button type="button" className="primary" disabled={busy} onClick={() => send({ type: 'next', step: step.id })}>
            {text.next}
          </button>
        ) : (
          <p className="muted hint">{text.waitNext}</p>
        ))}
      {error && <p className="error">{error}</p>}
    </>
  );
}
