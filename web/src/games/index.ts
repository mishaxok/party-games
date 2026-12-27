// Every game the site can show. A new game is its own folder here and a line in this list;
// its screens are a file of their own, downloaded only by those who play it.
import { SPY, type GameId } from '@party/shared';
import { part } from '../part';
import type { SiteGame } from '../room/game';

export const SITE_GAMES: Record<GameId, SiteGame> = {
  spy: { info: SPY, name: (t) => t.spy, screens: part('spy', () => import('./spy/screens').then((m) => m.spyScreens)) },
};
