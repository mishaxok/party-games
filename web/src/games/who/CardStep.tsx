import type { ReactNode } from 'react';
import type { Drawing, WhoCard, WhoStep } from '@party/shared';
import { act, useMoves } from './actions';
import { useWhoTexts } from './texts';

/** Sends an answer; false: the server hasn't taken it. */
export type Send = (answer: string[] | number[] | string | number | Drawing) => Promise<boolean>;

interface Props {
  card: WhoCard;
  step: WhoStep;
  /** Below the counter. */
  hint: string;
  /** false: only one player answers, there is nobody to count. */
  counted?: boolean;
  /** Another question: a button, while there is time for it. */
  canSwap?: boolean;
  children: (send: Send, busy: boolean) => ReactNode;
}

/** Under the question of a card where players write: their answers, then how many are ready. */
export function CardStep({ card, step, hint, counted = true, canSwap = false, children }: Props) {
  const { game } = useWhoTexts();
  const { busy, error, run } = useMoves();

  async function send(answer: string[] | number[] | string | number | Drawing): Promise<boolean> {
    let taken = false;
    await run(async () => {
      const outcome = await act({ type: 'answer', step: step.id, answer });
      taken = outcome.ok;
      return outcome;
    });
    return taken;
  }

  return (
    <>
      {children(send, busy)}
      <div className="action-bar trip-bottom">
        {counted && (
          <p className="round-label" role="status">
            {game.answered(card.answered.count, card.answered.total)}
          </p>
        )}
        {canSwap && (
          <div className="trip-buttons">
            <button type="button" disabled={busy} onClick={() => void run(() => act({ type: 'swap', step: step.id }))}>
              🔄 {game.swap}
            </button>
          </div>
        )}
        <p className="muted hint">{hint}</p>
        {error && <p className="error">{error}</p>}
      </div>
    </>
  );
}
