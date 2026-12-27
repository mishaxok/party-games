import type { PlayerView, RoundInfo } from '@party/shared';
import { useT } from '../../i18n';

interface Props {
  round: RoundInfo;
  players: PlayerView[];
  playerId: string;
  busy: boolean;
  /** The asker says whom they asked: the turn passes to that player. */
  onAsk: (targetId: string) => void;
}

/**
 * "Чей ход": everyone sees who asks now. The asker taps whom they asked, and the turn passes
 * to that player. Not to yourself, and not right back to whoever just asked you.
 */
export function TurnPanel({ round, players, playerId, busy, onAsk }: Props) {
  const t = useT();
  const asker = players.find((p) => p.id === round.askerId);
  if (!asker) return null;
  const askedBy = players.find((p) => p.id === round.askedById);
  const first = round.turnCount === 0;

  if (asker.id !== playerId) {
    return (
      <section className="turn" aria-label={t.turn.label}>
        <p>
          {first ? t.turn.first : t.turn.now}: <b>{asker.name}</b>
        </p>
      </section>
    );
  }

  const targets = players.filter((p) => p.id !== playerId && p.id !== askedBy?.id);
  return (
    <section className="turn me" aria-label={t.turn.label}>
      <p className="turn-title">{first ? t.turn.youFirst : t.turn.you}</p>
      <p>{t.turn.askAloud}</p>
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
