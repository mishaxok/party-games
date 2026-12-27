import type { WhoTableRow } from '@party/shared';
import { useT } from '../../i18n';
import { useWhoTexts } from './texts';

const MEDALS: Partial<Record<number, string>> = { 1: '🥇', 2: '🥈', 3: '🥉' };

/** Who is where; `withGained`: and what the last stop has brought. */
export function PointsTable({ rows, playerId, withGained = false }: { rows: WhoTableRow[]; playerId: string; withGained?: boolean }) {
  const t = useT();
  const text = useWhoTexts().game;
  return (
    <ol className="players points-table" aria-label={text.table}>
      {rows.map((row) => (
        <li key={row.playerId}>
          <span>
            {MEDALS[row.place] ?? `${row.place}.`} {row.name}
            {row.playerId === playerId && <span className="muted"> {t.you}</span>}
          </span>
          <span className="vote-cell">
            {withGained && <span className="muted">+{row.gained}</span>}
            <b>{row.points}</b>
          </span>
        </li>
      ))}
    </ol>
  );
}
