import { spyStatsPath, type RoomView } from '@party/shared';

/** A company's rooms lead to its statistics: in a new tab, so the game stays open. */
export function StatsLink({ room }: { room: RoomView }) {
  if (!room.company) return null;
  return (
    <a className="stats-link" href={spyStatsPath(room.code)} target="_blank" rel="noopener">
      📊 Статистика компании
    </a>
  );
}
