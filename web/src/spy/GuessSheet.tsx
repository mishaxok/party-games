interface Props {
  locations: string[];
  busy: boolean;
  onGuess: (location: string) => void;
  onClose: () => void;
}

/** Full-screen list for the spy to name the location. */
export function GuessSheet({ locations, busy, onGuess, onClose }: Props) {
  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label="Назвать локацию">
      <div className="sheet-body">
        <h2>Где мы? 🕵️</h2>
        <p className="muted">Угадаешь — победа твоя. Ошибёшься — победят мирные. Попытка одна.</p>
        <ul className="guess-list">
          {locations.map((name) => (
            <li key={name}>
              <button type="button" disabled={busy} onClick={() => onGuess(name)}>
                {name}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={onClose}>
          Отмена
        </button>
      </div>
    </div>
  );
}
