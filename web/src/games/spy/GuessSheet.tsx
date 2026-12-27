import { useState } from 'react';
import { MAX_GUESS_LENGTH, type Card } from '@party/shared';
import { useT } from '../../i18n';

interface Props {
  /** The spy's card: with `choices` the spy picks from them, without them types the guess. */
  card: Extract<Card, { isSpy: true }>;
  busy: boolean;
  onGuess: (answer: string) => void;
  onClose: () => void;
}

/** Full-screen sheet for the spy to name the location or the word. */
export function GuessSheet({ card, busy, onGuess, onClose }: Props) {
  const [typed, setTyped] = useState('');
  const t = useT();

  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label={t.guess.label[card.mode]}>
      <div className="sheet-body">
        <h2>{t.guess.title[card.mode]}</h2>
        <p className="muted">{t.guess.about}</p>
        {card.category !== null && (
          <p>
            {t.category}: <b>{card.category}</b>
          </p>
        )}
        {card.choices === null ? (
          <form
            className="guess-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (typed.trim()) onGuess(typed.trim());
            }}
          >
            <label className="field">
              <span>{t.guess.answer}</span>
              <input
                value={typed}
                maxLength={MAX_GUESS_LENGTH}
                autoComplete="off"
                autoCapitalize="sentences"
                enterKeyHint="done"
                onChange={(e) => setTyped(e.target.value)}
              />
            </label>
            <p className="muted hint-left">{t.guess.hint}</p>
            <button type="submit" className="primary" disabled={busy || !typed.trim()}>
              {t.guess.submit}
            </button>
          </form>
        ) : (
          <ul className="guess-list">
            {card.choices.map((name) => (
              <li key={name}>
                <button type="button" disabled={busy} onClick={() => onGuess(name)}>
                  {name}
                </button>
              </li>
            ))}
          </ul>
        )}
        <button type="button" onClick={onClose}>
          {t.cancel}
        </button>
      </div>
    </div>
  );
}
