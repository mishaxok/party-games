import { useState, type ReactNode } from 'react';
import { finalOf, type WhoAction, type WhoCard, type WhoProgram, type WhoRoomView, type WhoStep, type WhoTrip } from '@party/shared';
import { useT } from '../../i18n';
import { PhotoAlbum } from '../../photos/PhotoAlbum';
import { formatRemaining } from '../../room/clock';
import type { GameScreenProps } from '../../room/game';
import { act, useMoves } from './actions';
import { Avatars } from './Avatar';
import { ContextStep } from './Context';
import { DoodleStep } from './Doodle';
import { FinalStep } from './Final';
import { CardChoice, type ChoiceCard } from './Choice';
import { MimicStep } from './Mimic';
import { Narrator } from './Narrator';
import { PassStep } from './PassItOn';
import { PointsTable } from './PointsTable';
import { CardReveal } from './Reveal';
import { QuipStep } from './Quip';
import { RemixStep } from './Remix';
import { revealSeconds, TruthStep } from './Truth';
import { WarpStep } from './Warp';
import { WhoseStep } from './Whose';
import { StepTimer } from './StepTimer';
import { isTripLike } from './hint';
import { SayIsSame, SyncStep } from './Sync';
import { useWhoTexts } from './texts';
import { useNow } from './useNow';
import { isWritten } from './written';

export function TripScreen({ room, playerId, sessionToken, connected, onLeave }: GameScreenProps<WhoRoomView>) {
  const t = useT();
  const { trip, avatars, line } = room.game;
  if (!trip) return null;
  const isHost = room.players.some((p) => p.id === playerId && p.isHost);
  return (
    <Avatars value={avatars}>
      {/* key: the photos and drawings of a card are forgotten with the card. */}
      <PhotoAlbum key={`${trip.stop.number}.${trip.card?.number ?? 0}`} session={{ code: room.code, playerId, sessionToken }}>
        {/* key: a new step begins without the errors of the last one. */}
        <Step key={trip.step.id} trip={trip} passesItOn={finalOf(room.game.settings) === 'passItOn'} line={line} playerId={playerId} isHost={isHost} connected={connected} />
      </PhotoAlbum>
      <button type="button" className="quiet leave" disabled={!connected} onClick={onLeave}>
        {t.leaveRoom}
      </button>
    </Avatars>
  );
}

interface StepProps {
  trip: WhoTrip;
  /** The final is "pass it on". */
  passesItOn: boolean;
  line: string | null;
  playerId: string;
  isHost: boolean;
  connected: boolean;
}

function Step({ trip, passesItOn, line, playerId, isHost, connected }: StepProps) {
  const texts = useWhoTexts();
  const { game: text, evening } = texts;
  const final = passesItOn ? texts.passItOn : texts.final;
  const now = useNow();
  const { stop, step, card, names, intro, endsWithoutPlayersAt } = trip;
  /** The words of this evening; null: it goes from stop to stop. */
  const own = isTripLike(trip.program) ? null : texts[trip.program];
  const round = trip.program === 'aboutUs' ? texts.settings.programs.aboutUs : evening.rounds[stop.number - 1];
  const few = endsWithoutPlayersAt !== null && (
    <p className="banner" role="status">
      {text.fewPlayers(formatRemaining(endsWithoutPlayersAt - now))}
    </p>
  );
  const place = (
    <p className="muted trip-place">
      {stop.isFinal ? texts.final.title : own ? round : text.stop(stop.number, stop.total)}
      {card && stop.title && (
        <>
          <br />
          {stop.title}
        </>
      )}
    </p>
  );

  const topic = card?.type === 'truthWorld' ? card.topic : null;
  const topicTitle = topic ? (topic.chooserId === playerId ? texts.truth.pickTopic : texts.truth.picksTopic(names[topic.chooserId] ?? '')) : '';

  if (card && isWritten(card) && step.kind === 'choice') {
    return (
      <>
        <div className="trip-top">
          {place}
          <Question card={card} step={step} now={now} names={names} program={trip.program} title={topicTitle} />
        </div>
        {few}
        {card.type === 'quip' ? (
          <QuipStep card={card} step={step} connected={connected} line={line} />
        ) : card.type === 'remix' ? (
          <RemixStep card={card} step={step} connected={connected} line={line} />
        ) : card.type === 'context' ? (
          <ContextStep card={card} names={names} step={step} connected={connected} line={line} />
        ) : card.type === 'twoTruths' ? (
          <FinalStep card={card} names={names} step={step} playerId={playerId} connected={connected} line={line} />
        ) : card.type === 'sync' ? (
          <SyncStep card={card} step={step} connected={connected} line={line} />
        ) : card.type === 'whose' ? (
          <WhoseStep card={card} names={names} step={step} now={now} playerId={playerId} connected={connected} line={line} />
        ) : card.type === 'passItOn' ? (
          <PassStep card={card} names={names} step={step} connected={connected} line={line} />
        ) : card.type === 'warp' ? (
          <WarpStep card={card} names={names} step={step} playerId={playerId} connected={connected} line={line} />
        ) : card.type === 'doodle' ? (
          <DoodleStep card={card} names={names} step={step} playerId={playerId} connected={connected} line={line} />
        ) : card.type === 'mimic' ? (
          <MimicStep card={card} names={names} step={step} playerId={playerId} connected={connected} line={line} />
        ) : (
          <TruthStep card={card} names={names} step={step} now={now} playerId={playerId} connected={connected} line={line} />
        )}
      </>
    );
  }
  if (card && !isWritten(card) && step.kind === 'choice') {
    return <Choosing card={card} step={step} names={names} playerId={playerId} now={now} place={place} few={few} line={line} />;
  }
  return (
    <>
      {place}
      {few}
      {step.kind === 'intro' && (
        <div className="card trip-text trip-intro">
          <h2>{stop.isFinal ? final.title : own ? round : stop.title}</h2>
          <p>{stop.isFinal ? final.intro : own ? own.about[stop.number - 1] : intro}</p>
          {stop.times > 1 && <p className="turn">{own ? evening.times(stop.times) : text.double}</p>}
        </div>
      )}
      {step.kind === 'intro' && <Narrator line={line} />}
      {step.kind === 'table' && (
        <div className="trip-text">
          <h2>{own ? evening.over : text.stopOver}</h2>
          <p className="muted">{own ? own.overAbout : text.stopOverAbout}</p>
        </div>
      )}
      {trip.matches && <p className="result-personal">{texts.sync.matches(trip.matches.matched, trip.matches.cards)}</p>}
      {trip.table && <PointsTable rows={trip.table} playerId={playerId} withGained />}
      {step.kind === 'table' && <Narrator line={line} />}
      {card && step.kind === 'reveal' && (
        <>
          <Question card={card} step={step} now={now} names={names} program={trip.program} />
          <CardReveal card={card} names={names} playerId={playerId} />
          {card.type === 'sync' && <SayIsSame card={card} names={names} step={step} playerId={playerId} />}
          <Narrator line={line} after={(card.type === 'truthWorld' || card.type === 'truthHero') && card.outcome ? revealSeconds(card.outcome) : 1} />
        </>
      )}
      <NextButton step={step} isHost={isHost} now={now} />
    </>
  );
}

interface QuestionProps {
  card: WhoCard;
  step: WhoStep;
  now: number;
  names: Record<string, string>;
  program?: WhoProgram;
  /** Instead of the card's text, while it has none. */
  title?: string;
}

function Question({ card, step, now, names, program = 'trip', title }: QuestionProps) {
  const { game: text, quip, final, context, passItOn } = useWhoTexts();
  const labelOf = ({ number, total }: WhoCard) => {
    if (card.type === 'twoTruths') return card.turn ? final.turn(card.turn.number, card.turn.total) : '';
    if (card.type === 'truthHero' && card.turn) return final.turn(card.turn.number, card.turn.total);
    if (card.type === 'whose' && card.turn) return text.fact(card.turn.number, card.turn.total);
    const battle = card.type === 'quip' || card.type === 'remix' ? card.battle : null;
    if (battle) return quip.battle(battle.number, battle.total);
    // Here and not above the canvas: "ready" has to be in sight.
    if (card.type === 'passItOn' && card.portrait) return passItOn.portrait(names[card.portrait.ownerId] ?? '');
    // An evening of jokes has one card in a round: nothing to count.
    if (total === 1) return '';
    return program === 'lies' ? text.fact(number, total) : text.card(number, total);
  };
  const passText = card.type === 'passItOn' && card.pass ? passItOn[card.stage === 'voting' ? 'best' : 'tasks'][card.pass] : '';
  return (
    <div className="trip-text">
      <StepTimer label={labelOf(card)} step={step} now={now} />
      {card.type === 'mimic' && <p className="mimic-face">{card.emoji}</p>}
      <p className="trip-question">{card.type === 'twoTruths' ? (card.entry ? final.write : card.turn ? final.find : '') : card.text || title || passText || (card.type === 'context' ? (card.quote ? context.headline : card.pairs ? context.which : '') : card.type === 'quip' ? quip.writeTwo : '')}</p>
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
        <Question card={card} step={step} now={now} names={names} />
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
