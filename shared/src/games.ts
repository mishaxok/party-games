// The games of the platform: what everybody needs to know about a game without its rules.
// Knows nothing about any game's own file (server/src/sharedBoundaries.test.ts checks it).

export interface GameInfo {
  id: string;
  /** The game's page; its rooms are at <path>/CODE. */
  path: string;
  minPlayers: number;
  maxPlayers: number;
  /** Its rooms can be pinned as companies. The database keeps the settings of one game so far. */
  companies?: true;
}

export const SPY = { id: 'spy', path: '/spy', minPlayers: 3, maxPlayers: 10, companies: true } as const satisfies GameInfo;
export const WHO = { id: 'who', path: '/who', minPlayers: 3, maxPlayers: 10 } as const satisfies GameInfo;

/** Every game the site opens. The first one is where the site root leads. */
export const GAMES = [SPY, WHO] as const satisfies readonly GameInfo[];
export type GameId = (typeof GAMES)[number]['id'];

/** The game a room says it plays; undefined: this version of the site doesn't know it. */
export function gameById(id: string): (typeof GAMES)[number] | undefined {
  return GAMES.find((game) => game.id === id);
}

/** URL path of a room: the invite link and the QR code lead here. */
export function gameRoomPath(game: GameInfo, code: string): string {
  return `${game.path}/${code}`;
}

/** The statistics page of a company (its code is the room's). */
export function gameStatsPath(game: GameInfo, code: string): string {
  return `${gameRoomPath(game, code)}/stats`;
}

export interface GameRoute {
  game: (typeof GAMES)[number];
  /** As it is in the address (maybe %-encoded); '' on the game's own page. */
  code: string;
  /** The company's statistics, not the room itself. */
  stats: boolean;
}

/** What a game's address leads to: /spy, /spy/CODE or /spy/CODE/stats. null: not a game's page. */
export function parseGamePath(pathname: string): GameRoute | null {
  const match = /^(\/[^/]+)(?:\/([^/]+)(\/stats)?)?\/?$/.exec(pathname);
  const game = match && GAMES.find((g) => g.path === match[1]);
  return game ? { game, code: match[2] ?? '', stats: match[3] !== undefined } : null;
}
