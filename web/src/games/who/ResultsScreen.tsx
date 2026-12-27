import { WHO, type WhoRoomView } from '@party/shared';
import { useT } from '../../i18n';
import type { GameScreenProps } from '../../room/game';
import { act, startTrip, useMoves } from './actions';
import { Avatars } from './Avatar';
import { AdultPanel } from './AdultPanel';
import { startHint } from './hint';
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

  return (
    <>
      <div className="card trip-text">
        <h2>{texts.results.title}</h2>
        {results.early && <p>{texts.results.early}</p>}
        <p className="muted">{texts.results.summary(results.stops, results.cards)}</p>
      </div>

      <Avatars value={room.game.avatars}>
        <PointsTable rows={results.table} playerId={playerId} />
      </Avatars>

      {/* Somebody new came in since the last trip: 18+ needs their word too. */}
      {adults && adults.confirmed < adults.total && <AdultPanel adults={adults} />}

      {isHost ? (
        <>
          <button type="button" className="primary" disabled={busy || missing > 0 || hint.blocked} onClick={() => void run(startTrip)}>
            {texts.results.again}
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
        <p className="muted hint">{t.results.waitHost}</p>
      )}
      {error && <p className="error">{error}</p>}

      <button type="button" onClick={onLeave}>
        {t.leaveRoom}
      </button>
    </>
  );
}
