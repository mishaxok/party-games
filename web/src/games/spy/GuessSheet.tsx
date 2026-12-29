import type { Card } from '@party/shared';
import { useT } from '../../i18n';
import { GuessForm } from './GuessForm';

interface Props {
  card: Extract<Card, { isSpy: true }>;
  busy: boolean;
  onGuess: (answer: string) => void;
  onClose: () => void;
}

/** Full-screen sheet for the spy to name the location or the word. */
export function GuessSheet({ card, busy, onGuess, onClose }: Props) {
  const t = useT();

  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label={t.guess.label[card.mode]}>
      <div className="sheet-body">
        <h2>{t.guess.title[card.mode]}</h2>
        <p className="muted">{t.guess.about}</p>
        <GuessForm card={card} busy={busy} onGuess={onGuess} />
        <button type="button" onClick={onClose}>
          {t.cancel}
        </button>
      </div>
    </div>
  );
}
