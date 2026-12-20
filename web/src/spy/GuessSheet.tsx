import { useState } from 'react';
import { MAX_GUESS_LENGTH, type Card } from '@party/shared';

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
  const isWords = card.mode === 'words';

  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label={isWords ? 'Назвать слово' : 'Назвать локацию'}>
      <div className="sheet-body">
        <h2>{isWords ? 'Какое слово? 🕵️' : 'Где мы? 🕵️'}</h2>
        <p className="muted">Угадаешь — победа твоя. Ошибёшься — победят мирные. Попытка одна.</p>
        {card.category !== null && (
          <p>
            Категория: <b>{card.category}</b>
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
              <span>Твой ответ</span>
              <input
                value={typed}
                maxLength={MAX_GUESS_LENGTH}
                autoComplete="off"
                autoCapitalize="sentences"
                enterKeyHint="done"
                onChange={(e) => setTyped(e.target.value)}
              />
            </label>
            <p className="muted hint-left">Регистр и «ё» не важны.</p>
            <button type="submit" className="primary" disabled={busy || !typed.trim()}>
              Назвать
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
          Отмена
        </button>
      </div>
    </div>
  );
}
