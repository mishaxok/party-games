import { minPlayersOf, WHO, type WhoRoomView } from '@party/shared';
import { useT } from '../../i18n';
import { PhotoAlbum } from '../../photos/PhotoAlbum';
import type { GameScreenProps } from '../../room/game';
import { StatsLink } from '../../room/StatsLink';
import { act, startTrip, useMoves } from './actions';
import { Avatars } from './Avatar';
import { AdultPanel } from './AdultPanel';
import { isTripLike, startHint } from './hint';
import { Narrator } from './Narrator';
import { Podium } from './Podium';
import { Keepsakes } from './PassItOn';
import { PointsTable } from './PointsTable';
import { SyncResult } from './Sync';
import { useWhoTexts } from './texts';

export function ResultsScreen({ room, playerId, sessionToken, onLeave }: GameScreenProps<WhoRoomView>) {
  const t = useT();
  const texts = useWhoTexts();
  const { busy, error, run } = useMoves();
  const { results, adults } = room.game;
  if (!results) return null;

  const isHost = room.players.some((p) => p.id === playerId && p.isHost);
  const missing = minPlayersOf(room.game.settings.program) - room.players.length;
  const hint = startHint(texts, room, isHost);
  const { program, matches } = results;
  const { title, early } = program === 'trip' ? texts.results : program === 'sync' ? texts.sync : texts.evening;

  return (
    <>
      <div className="card trip-text">
        <h2>{title}</h2>
        {results.early && <p>{early}</p>}
        {results.program === 'trip' && <p className="muted">{texts.results.summary(results.stops, results.cards)}</p>}
        {!isTripLike(program) && !results.early && <p className="muted">{results.program === 'aboutUs' ? texts.aboutUs.summary : texts.evening.summary}</p>}
      </div>

      <Avatars value={room.game.avatars}>
        {matches ? <SyncResult matches={matches} /> : <Podium rows={results.table} />}
        <Narrator line={room.game.line} />
        {!matches && <PointsTable rows={results.table} playerId={playerId} titles={results.titles} />}
        {results.portraits.length > 0 && (
          <PhotoAlbum session={{ code: room.code, playerId, sessionToken }}>
            <Keepsakes portraits={results.portraits} names={Object.fromEntries(results.table.map(({ playerId: id, name }) => [id, name]))} />
          </PhotoAlbum>
        )}
      </Avatars>

      {/* Somebody new came in since the last trip: 18+ needs their word too. */}
      {adults && adults.confirmed < adults.total && <AdultPanel adults={adults} />}

      {isHost ? (
        <>
          <button type="button" className="primary" disabled={busy || missing > 0 || hint.blocked} onClick={() => void run(startTrip)}>
            {results.program === 'trip' ? texts.results.again : texts[results.program].startNew}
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
        <p className="muted hint">{isTripLike(program) ? texts.waitHost : texts.evening.waitHost}</p>
      )}
      {error && <p className="error">{error}</p>}

      <StatsLink game={WHO} room={room} />

      <button type="button" onClick={onLeave}>
        {t.leaveRoom}
      </button>
    </>
  );
}
