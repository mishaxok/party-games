import type { PlayerView, RoundInfo } from '@party/shared';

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
  const asker = players.find((p) => p.id === round.askerId);
  if (!asker) return null;
  const askedBy = players.find((p) => p.id === round.askedById);
  const first = round.turnCount === 0;

  if (asker.id !== playerId) {
    return (
      <section className="turn" aria-label="Чей ход">
        <p>
          {first ? 'Первым спрашивает' : 'Сейчас спрашивает'}: <b>{asker.name}</b>
        </p>
      </section>
    );
  }

  const targets = players.filter((p) => p.id !== playerId && p.id !== askedBy?.id);
  return (
    <section className="turn me" aria-label="Чей ход">
      <p className="turn-title">{first ? 'Ты спрашиваешь первым! 🎤' : 'Твоя очередь спрашивать! 🎤'}</p>
      <p>Задай вопрос и нажми, кому:</p>
      <ul className="turn-targets">
        {targets.map((p) => (
          <li key={p.id}>
            <button type="button" disabled={busy} onClick={() => onAsk(p.id)}>
              {p.name}
            </button>
          </li>
        ))}
      </ul>
      {askedBy && <p className="turn-note">{askedBy.name} только что спрашивал(а) тебя — в ответ нельзя.</p>}
    </section>
  );
}
