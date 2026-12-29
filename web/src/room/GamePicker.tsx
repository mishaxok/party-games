import { useState } from 'react';
import { useT } from '../i18n';
import type { SiteGame } from './game';
import type { SetGameOutcome } from './outcomes';

interface Props {
  /** Every game of the site. */
  games: readonly SiteGame[];
  current: SiteGame;
  /** The host of an ordinary room; the others only see what is played. */
  canChoose: boolean;
  onChoose: (gameId: string) => Promise<SetGameOutcome>;
}

/** What the room plays. The code and the players stay whatever the host chooses. */
export function GamePicker({ games, current, canChoose, onChoose }: Props) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!canChoose) {
    return (
      <p>
        {t.lobby.game}: <b>{current.name(t)}</b>
      </p>
    );
  }

  async function choose(game: SiteGame) {
    if (game.info.id === current.info.id) return;
    setBusy(true);
    setError('');
    // Its screens first: then the lobby just changes, without going away while they load.
    await game.screens.settled();
    const result = await onChoose(game.info.id);
    if (!result.ok) setError(t.errors.setGame[result.error]);
    setBusy(false);
  }

  return (
    <section className="setting" aria-label={t.lobby.game}>
      <h2>{t.lobby.game}</h2>
      <div className="segmented" role="radiogroup" aria-label={t.lobby.game}>
        {games.map((game) => {
          const chosen = game.info.id === current.info.id;
          return (
            <button
              key={game.info.id}
              type="button"
              role="radio"
              aria-checked={chosen}
              className={chosen ? 'selected' : ''}
              disabled={busy}
              onClick={() => void choose(game)}
            >
              {game.name(t)}
            </button>
          );
        })}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
