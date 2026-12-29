import { useState } from 'react';
import { MAX_GUESS_LENGTH, type Card } from '@party/shared';
import { useT } from '../../i18n';

interface Props {
  /** The spy's card: with `choices` the spy picks from them, without them types the guess. */
  card: Extract<Card, { isSpy: true }>;
  busy: boolean;
  onGuess: (answer: string) => void;
}

/** How the spy names the location or the word: in the middle of a round and with the last chance. */
export function GuessForm({ card, busy, onGuess }: Props) {
  const [typed, setTyped] = useState('');
  const t = useT();

  return (
    <>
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
    </>
  );
}
