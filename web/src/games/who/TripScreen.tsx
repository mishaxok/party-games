import { useState, type ReactNode } from 'react';
import type { WhoAction, WhoCard, WhoRoomView, WhoStep, WhoTrip } from '@party/shared';
import { useT } from '../../i18n';
import { formatRemaining } from '../../room/clock';
import type { GameScreenProps } from '../../room/game';
import { act, useMoves } from './actions';
import { Avatars } from './Avatar';
import { CardChoice, type ChoiceCard } from './Choice';
import { Narrator } from './Narrator';
import { PointsTable } from './PointsTable';
import { CardReveal } from './Reveal';
import { QuipStep } from './Quip';
import { revealSeconds, TruthStep } from './Truth';
import { StepTimer } from './StepTimer';
import { useWhoTexts } from './texts';
import { useNow } from './useNow';

export function TripScreen({ room, playerId, connected, onLeave }: GameScreenProps<WhoRoomView>) {
  const t = useT();
  const { trip, avatars, line } = room.game;
  if (!trip) return null;
  const isHost = room.players.some((p) => p.id === playerId && p.isHost);
  return (
    <Avatars value={avatars}>
      {/* key: a new step begins without the errors of the last one. */}
      <Step key={trip.step.id} trip={trip} line={line} playerId={playerId} isHost={isHost} connected={connected} />
      <button type="button" className="quiet leave" disabled={!connected} onClick={onLeave}>
        {t.leaveRoom}
      </button>
    </Avatars>
  );
}

interface StepProps {
  trip: WhoTrip;
  line: string | null;
  playerId: string;
  isHost: boolean;
  connected: boolean;
}

function Step({ trip, line, playerId, isHost, connected }: StepProps) {
  const { game: text, jokes } = useWhoTexts();
  const now = useNow();
  const { stop, step, card, names, intro, endsWithoutPlayersAt } = trip;
  const isTrip = trip.program === 'trip';
  const few = endsWithoutPlayersAt !== null && (
    <p className="banner" role="status">
      {text.fewPlayers(formatRemaining(endsWithoutPlayersAt - now))}
    </p>
  );
  const place = (
    <p className="muted trip-place">
      {isTrip ? text.stop(stop.number, stop.total) : jokes.rounds[stop.number - 1]}
      {card && isTrip && (
        <>
          <br />
          {stop.title}
        </>
      )}
    </p>
  );

  if ((card?.type === 'quip' || card?.type === 'truthWorld') && step.kind === 'choice') {
    return (
      <>
        <div className="trip-top">
          {place}
          <Question card={card} step={step} now={now} />
        </div>
        {few}
        {card.type === 'quip' ? (
          <QuipStep card={card} step={step} connected={connected} line={line} />
        ) : (
          <TruthStep card={card} step={step} connected={connected} line={line} />
        )}
      </>
    );
  }
  if (card && card.type !== 'quip' && card.type !== 'truthWorld' && step.kind === 'choice') {
    return <Choosing card={card} step={step} names={names} playerId={playerId} now={now} place={place} few={few} line={line} />;
  }
  return (
    <>
      {place}
      {few}
      {step.kind === 'intro' && (
        <div className="card trip-text trip-intro">
          <h2>{isTrip ? stop.title : jokes.rounds[stop.number - 1]}</h2>
          <p>{isTrip ? intro : jokes.about[stop.number - 1]}</p>
          {stop.times > 1 && <p className="turn">{isTrip ? text.double : jokes.times(stop.times)}</p>}
        </div>
      )}
      {step.kind === 'intro' && <Narrator line={line} />}
      {step.kind === 'table' && (
        <div className="trip-text">
          <h2>{isTrip ? text.stopOver : jokes.over}</h2>
          <p className="muted">{isTrip ? text.stopOverAbout : jokes.overAbout}</p>
        </div>
      )}
      {trip.table && <PointsTable rows={trip.table} playerId={playerId} withGained />}
      {step.kind === 'table' && <Narrator line={line} />}
      {card && step.kind === 'reveal' && (
        <>
          <Question card={card} step={step} now={now} />
          <CardReveal card={card} names={names} playerId={playerId} />
          <Narrator line={line} after={card.type === 'truthWorld' && card.outcome ? revealSeconds(card.outcome) : 1} />
        </>
      )}
      <NextButton step={step} isHost={isHost} now={now} />
    </>
  );
}

function Question({ card, step, now }: { card: WhoCard; step: WhoStep; now: number }) {
  const { game: text, quip } = useWhoTexts();
  const labelOf = ({ number, total }: WhoCard) => {
    const battle = card.type === 'quip' ? card.battle : null;
    if (battle) return quip.battle(battle.number, battle.total);
    // An evening of jokes has one card in a round: nothing to count.
    return total > 1 ? text.card(number, total) : '';
  };
  return (
    <div className="trip-text">
      <StepTimer label={labelOf(card)} step={step} now={now} />
      <p className="trip-question">{card.text || quip.writeTwo}</p>
    </div>
  );
}

/** Everybody may turn the page after a while, the host at once. */
function NextButton({ step, isHost, now }: { step: WhoStep; isHost: boolean; now: number }) {
  const text = useWhoTexts().game;
  const { busy, error, run } = useMoves();
  const canGoOn = isHost || (step.nextForAllAt !== null && now >= step.nextForAllAt);
  return (
    <div className="action-bar trip-bottom">
      {canGoOn ? (
        <button type="button" className="primary" disabled={busy} onClick={() => void run(() => act({ type: 'next', step: step.id }))}>
          {text.next}
        </button>
      ) : (
        <p className="muted hint">{text.waitNext}</p>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

interface ChoosingProps {
  card: ChoiceCard;
  step: WhoStep;
  names: Record<string, string>;
  playerId: string;
  now: number;
  place: ReactNode;
  few: ReactNode;
  line: string | null;
}

/** Three zones: the question and the time stay above, the counter and the joker below, the answers move between them. */
function Choosing({ card, step, names, playerId, now, place, few, line }: ChoosingProps) {
  const text = useWhoTexts().game;
  const { busy, error, run } = useMoves();
  // The joker goes with the answer: until there is one, only this phone knows of it.
  const [joker, setJoker] = useState(card.joker?.mine ?? false);
  const hasAnswered = card.mine !== null;
  const canSwap = card.swapUntil !== null && now < card.swapUntil;

  const send = (action: WhoAction) => void run(() => act(action));
  const answer = (value: string | number, withJoker: boolean) => send({ type: 'answer', step: step.id, answer: value, joker: withJoker });
  function toggleJoker() {
    setJoker(!joker);
    if (card.mine !== null) answer(card.mine, !joker);
  }

  /** One line about what matters now. */
  function hint(): string {
    if (joker && !hasAnswered) return text.jokerWaits;
    if (line) return line;
    if (hasAnswered) return text.done;
    if (canSwap) return text.swapHint;
    return card.joker && card.joker.left > 0 ? text.jokerHint : '';
  }

  return (
    <>
      <div className="trip-top">
        {place}
        <Question card={card} step={step} now={now} />
      </div>
      {few}
      {card.swapped && <p className="muted hint">{text.swapped}</p>}
      <CardChoice
        card={card}
        names={names}
        playerId={playerId}
        busy={busy}
        onAnswer={(value) => answer(value, joker && card.joker !== null)}
      />
      <div className="action-bar trip-bottom">
        <p className="round-label" role="status">
          {text.answered(card.answered.count, card.answered.total)}
        </p>
        {(card.joker || canSwap) && (
          <div className="trip-buttons">
            {card.joker && (
              <button
                type="button"
                className={joker ? 'primary' : ''}
                aria-pressed={joker}
                disabled={busy || card.joker.left === 0}
                onClick={toggleJoker}
              >
                🃏 {text.joker(card.joker.left)}
              </button>
            )}
            {canSwap && (
              <button type="button" disabled={busy} onClick={() => send({ type: 'swap', step: step.id })}>
                🔄 {text.swap}
              </button>
            )}
          </div>
        )}
        <p className="muted hint">{hint()}</p>
        {error && <p className="error">{error}</p>}
      </div>
    </>
  );
}
