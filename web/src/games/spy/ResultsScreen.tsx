import { useState } from 'react';
import { MIN_PLAYERS, SPY, type RoomView, type RoundOutcome, type SpyMode } from '@party/shared';
import { gameError, type GameActions, type GameOutcome } from './actions';
import { useT, type Texts } from '../../i18n';
import { StatsLink } from '../../room/StatsLink';

interface Props {
  room: RoomView;
  playerId: string;
  actions: GameActions;
  onLeave: () => void;
}

function explain(t: Texts['results'], outcome: RoundOutcome, mode: SpyMode): string {
  switch (outcome.kind) {
    case 'spy-caught':
      return outcome.guess === null ? t.caughtSilent : t.caughtMissed(outcome.guess);
    case 'wrong-accusation':
      return t.wrongAccusation(outcome.accusedName);
    case 'spy-guessed':
      return (outcome.lastChance ? t.caughtGuessed : t.guessed)[mode](outcome.guess);
    case 'spy-missed':
      return t.missed(outcome.guess);
    case 'no-decision':
      return t.noDecision;
  }
}

export function ResultsScreen({ room, playerId, actions, onLeave }: Props) {
  const t = useT();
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
    if (!outcome.ok) setError(gameError(t, outcome.error));
    setBusy(false);
  }

  return (
    <>
      <p className="muted round-label">{t.results.title(result.roundNumber)}</p>

      <div className={`result-banner ${result.winner}`}>
        <p className="result-title">{result.winner === 'spy' ? t.results.spyWon : t.results.civiliansWon}</p>
        <p>{explain(t.results, result.outcome, result.mode)}</p>
      </div>

      {iPlayed && (
        <p className="result-personal">
          {myTeamWon ? t.results.teamWon : t.results.teamLost}
        </p>
      )}

      <div className="card result-facts">
        <p>
          <span className="muted">{t.spy}: </span>
          <b>{result.spyName}</b>
          {iWasSpy && <span className="muted"> {t.you}</span>}
        </p>
        <p>
          <span className="muted">{result.mode === 'words' ? t.word : t.location}: </span>
          <b>{result.location}</b>
        </p>
      </div>

      <h2>{t.results.whoVoted}</h2>
      <ul className="players">
        {result.votes.map((v) => (
          <li key={v.voterId}>
            <span>
              {v.voterName}
              {v.voterId === playerId && <span className="muted"> {t.you}</span>}
              {v.voterId === result.spyId && <span title={t.spy}> 🕵️</span>}
            </span>
            <span className={v.suspectName === result.spyName ? 'vote-right' : 'muted'}>
              {v.suspectName ? `→ ${v.suspectName}` : t.results.didNotVote}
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
            {t.results.again}
          </button>
          {missing > 0 && <p className="muted hint">{t.results.needPlayers(missing)}</p>}
          <button type="button" disabled={busy} onClick={() => void run(actions.toLobby)}>
            {t.results.toLobby}
          </button>
        </>
      ) : (
        <p className="muted hint">{t.results.waitHost}</p>
      )}
      {error && <p className="error">{error}</p>}

      <StatsLink game={SPY} room={room} />

      <button type="button" onClick={onLeave}>
        {t.leaveRoom}
      </button>
    </>
  );
}
