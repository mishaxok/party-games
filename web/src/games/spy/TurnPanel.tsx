import { useEffect, useState } from 'react';
import type { PlayerView, RoundInfo } from '@party/shared';
import { useT } from '../../i18n';

interface Props {
  round: RoundInfo;
  players: PlayerView[];
  playerId: string;
  busy: boolean;
  /** The asker chooses whom to ask. */
  onAsk: (targetId: string) => void;
  /** The question has been asked: the turn passes on. */
  onAsked: () => void;
  /** The asker wants to choose somebody else. */
  onUnask: () => void;
}

/** The second tap of a double tap on a name must not confirm the question. */
const CONFIRM_DELAY_MS = 1000;

/**
 * "Чей ход", live: the asker chooses whom to ask, asks aloud and says so; only then the turn
 * passes. Everyone sees both steps. Not yourself, and not right back whoever just asked you.
 */
export function TurnPanel({ round, players, playerId, busy, onAsk, onAsked, onUnask }: Props) {
  const t = useT();
  const asker = players.find((p) => p.id === round.askerId);
  if (!asker) return null;
  const isAsker = asker.id === playerId;
  const target = players.find((p) => p.id === round.askingId);

  if (target) {
    if (isAsker) return <Asking key={target.id} target={target.name} busy={busy} onAsked={onAsked} onUnask={onUnask} />;
    const isTarget = target.id === playerId;
    return (
      <section className={isTarget ? 'turn me' : 'turn'} aria-label={t.turn.label}>
        {isTarget ? (
          <p className="turn-title">{t.turn.asksYou(asker.name)}</p>
        ) : (
          <p className="turn-pair">{t.turn.pair(asker.name, target.name)}</p>
        )}
      </section>
    );
  }

  const askedBy = players.find((p) => p.id === round.askedById);
  const first = round.turnCount === 0;
  if (!isAsker) {
    return (
      <section className="turn" aria-label={t.turn.label}>
        <p>
          {first ? (
            t.turn.starts(asker.name)
          ) : askedBy ? (
            t.turn.answers(asker.name)
          ) : (
            // Whoever asked them has left: there is nothing to answer.
            <>
              {t.turn.now}: <b>{asker.name}</b>
            </>
          )}
        </p>
      </section>
    );
  }

  const targets = players.filter((p) => p.id !== playerId && p.id !== askedBy?.id);
  return (
    <section className="turn me" aria-label={t.turn.label}>
      <p className="turn-title">{first ? t.turn.youStart : askedBy ? t.turn.answerAloud : t.turn.you}</p>
      <p>{askedBy ? t.turn.thenChoose : t.turn.choose}</p>
      <ul className="turn-targets">
        {targets.map((p) => (
          <li key={p.id}>
            <button type="button" disabled={busy} onClick={() => onAsk(p.id)}>
              {p.name}
            </button>
          </li>
        ))}
      </ul>
      {askedBy && <p className="turn-note">{t.turn.notBack(askedBy.name)}</p>}
    </section>
  );
}

/** The asker's second step: ask aloud, then pass the turn on, or choose somebody else. */
function Asking({
  target,
  busy,
  onAsked,
  onUnask,
}: {
  target: string;
  busy: boolean;
  onAsked: () => void;
  onUnask: () => void;
}) {
  const t = useT();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), CONFIRM_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <section className="turn me" aria-label={t.turn.label}>
      <p className="turn-pair">{t.turn.youAsk(target)}</p>
      <p>{t.turn.askAloud}</p>
      <button type="button" className="primary" disabled={busy || !ready} onClick={onAsked}>
        {t.turn.asked}
      </button>
      <button type="button" className="turn-back" disabled={busy} onClick={onUnask}>
        {t.turn.chooseOther}
      </button>
    </section>
  );
}
