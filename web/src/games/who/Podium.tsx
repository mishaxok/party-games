import type { WhoTableRow } from '@party/shared';
import { Avatar } from './Avatar';
import { useWhoTexts } from './texts';

const PLACES = [2, 1, 3] as const;

/** The first three places, the first in the middle and the highest. Equal points share a step. */
export function Podium({ rows }: { rows: WhoTableRow[] }) {
  const { podium } = useWhoTexts().results;
  // Nobody has any points: nothing to stand on.
  if (!rows.some((row) => row.points > 0)) return null;
  const steps = PLACES.map((place) => ({ place, players: rows.filter((row) => row.place === place) })).filter((step) => step.players.length > 0);
  return (
    <ol className="podium" aria-label={podium}>
      {steps.map(({ place, players }) => (
        <li key={place} className={`place-${place}`}>
          {players.map((row) => (
            <span key={row.playerId} className="podium-player">
              <Avatar id={row.playerId} big={place === 1 && players.length < 3} />
              <b>{row.name}</b>
            </span>
          ))}
          <span className="podium-step">{place}</span>
        </li>
      ))}
    </ol>
  );
}
