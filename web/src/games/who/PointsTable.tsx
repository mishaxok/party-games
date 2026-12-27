import type { WhoTableRow } from '@party/shared';
import { useT } from '../../i18n';
import { Avatar } from './Avatar';
import { useWhoTexts } from './texts';

const MEDALS: Partial<Record<number, string>> = { 1: '🥇', 2: '🥈', 3: '🥉' };

/** Who is where; `withGained`: what the last stop has brought, and who went up or down. */
export function PointsTable({ rows, playerId, withGained = false }: { rows: WhoTableRow[]; playerId: string; withGained?: boolean }) {
  const t = useT();
  const text = useWhoTexts().game;
  return (
    <ol className="players points-table" aria-label={text.table}>
      {rows.map((row) => (
        <li key={row.playerId} className={row.playerId === playerId ? 'mine' : ''}>
          <span className="named">
            <Avatar id={row.playerId} />
            <span>
              {MEDALS[row.place] ?? `${row.place}.`} {row.name}
              {row.playerId === playerId && <span className="muted"> {t.you}</span>}
            </span>
          </span>
          <span className="vote-cell">
            {withGained && row.before !== null && <Moved by={row.before - row.place} />}
            {withGained && <span className="muted">+{row.gained}</span>}
            <b>{row.points}</b>
          </span>
        </li>
      ))}
    </ol>
  );
}

function Moved({ by }: { by: number }) {
  const text = useWhoTexts().game;
  if (by === 0) return null;
  const label = by > 0 ? text.up(by) : text.down(-by);
  return (
    <span className={by > 0 ? 'moved up' : 'moved down'} role="img" aria-label={label} title={label}>
      {by > 0 ? '▲' : '▼'}
      {Math.abs(by)}
    </span>
  );
}
