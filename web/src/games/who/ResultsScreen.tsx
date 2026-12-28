import { WHO, type WhoRoomView } from '@party/shared';
import { useT } from '../../i18n';
import type { GameScreenProps } from '../../room/game';
import { act, startTrip, useMoves } from './actions';
import { Avatars } from './Avatar';
import { AdultPanel } from './AdultPanel';
import { startHint } from './hint';
import { Narrator } from './Narrator';
import { Podium } from './Podium';
import { PointsTable } from './PointsTable';
import { useWhoTexts } from './texts';

export function ResultsScreen({ room, playerId, onLeave }: GameScreenProps<WhoRoomView>) {
  const t = useT();
  const texts = useWhoTexts();
  const { busy, error, run } = useMoves();
  const { results, adults } = room.game;
  if (!results) return null;

  const isHost = room.players.some((p) => p.id === playerId && p.isHost);
  const missing = WHO.minPlayers - room.players.length;
  const hint = startHint(texts, room, isHost);
  const isTrip = results.program === 'trip';
  const { title, early } = isTrip ? texts.results : texts.jokes;

  return (
    <>
      <div className="card trip-text">
        <h2>{title}</h2>
        {results.early && <p>{early}</p>}
        {isTrip && <p className="muted">{texts.results.summary(results.stops, results.cards)}</p>}
        {!isTrip && !results.early && <p className="muted">{texts.jokes.summary}</p>}
      </div>

      <Avatars value={room.game.avatars}>
        <Podium rows={results.table} />
        <Narrator line={room.game.line} />
        <PointsTable rows={results.table} playerId={playerId} titles={results.titles} />
      </Avatars>

      {/* Somebody new came in since the last trip: 18+ needs their word too. */}
      {adults && adults.confirmed < adults.total && <AdultPanel adults={adults} />}

      {isHost ? (
        <>
          <button type="button" className="primary" disabled={busy || missing > 0 || hint.blocked} onClick={() => void run(startTrip)}>
            {isTrip ? texts.results.again : texts.jokes.startNew}
          </button>
          {missing > 0 ? (
            <p className="muted hint">{t.results.needPlayers(missing)}</p>
          ) : (
            hint.blocked && <p className="muted hint">{hint.text}</p>
          )}
          <button type="button" disabled={busy} onClick={() => void run(() => act({ type: 'toLobby' }))}>
            {t.results.toLobby}
          </button>
        </>
      ) : (
        <p className="muted hint">{isTrip ? texts.waitHost : texts.jokes.waitHost}</p>
      )}
      {error && <p className="error">{error}</p>}

      <button type="button" onClick={onLeave}>
        {t.leaveRoom}
      </button>
    </>
  );
}
