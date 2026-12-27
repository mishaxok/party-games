import type { WhoTableRow, WhoTitle } from '@party/shared';
import { useT } from '../../i18n';
import { Avatar } from './Avatar';
import { useWhoTexts } from './texts';

const MEDALS: Partial<Record<number, string>> = { 1: '🥇', 2: '🥈', 3: '🥉' };

interface Props {
  rows: WhoTableRow[];
  playerId: string;
  /** What the last stop has brought, and who went up or down. */
  withGained?: boolean;
  /** At the end: player id -> title. */
  titles?: Record<string, WhoTitle>;
}

/** Who is where. */
export function PointsTable({ rows, playerId, withGained = false, titles = {} }: Props) {
  const t = useT();
  const { game: text, titles: titleTexts } = useWhoTexts();
  const titleOf = (id: string) => titles[id] && titleTexts[titles[id]];
  return (
    <ol className="players points-table" aria-label={text.table}>
      {rows.map((row) => (
        <li key={row.playerId} className={row.playerId === playerId ? 'mine' : ''}>
          <span className="named">
            <Avatar id={row.playerId} />
            <span>
              {MEDALS[row.place] ?? `${row.place}.`} {row.name}
              {row.playerId === playerId && <span className="muted"> {t.you}</span>}
              <PlayerTitle title={titleOf(row.playerId)} />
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

function PlayerTitle({ title }: { title: { icon: string; name: string; about: string } | undefined }) {
  if (!title) return null;
  return (
    <span className="player-title">
      <b>
        {title.icon} {title.name}
      </b>
      <span className="muted">{title.about}</span>
    </span>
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
