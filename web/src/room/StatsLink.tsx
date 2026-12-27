import { gameStatsPath, type GameInfo, type RoomViewBase } from '@party/shared';
import { useT } from '../i18n';

/** A company's rooms lead to its statistics: in a new tab, so the game stays open. */
export function StatsLink({ game, room }: { game: GameInfo; room: RoomViewBase }) {
  const t = useT();
  if (!room.company) return null;
  return (
    <a className="stats-link" href={gameStatsPath(game, room.code)} target="_blank" rel="noopener">
      📊 {t.lobby.stats}
    </a>
  );
}
