import { describe, expect, it } from 'vitest';
import { gameRoomPath, GAMES, gameStatsPath, parseGamePath, SPY, WHO, gameById } from './games.js';

describe('the addresses of the games', () => {
  it('stay as they are: links, QR codes and home screen icons lead there', () => {
    expect(GAMES.map((game) => game.path)).toEqual(['/spy', '/who']);
    expect(gameRoomPath(SPY, 'ABCD')).toBe('/spy/ABCD');
    expect(gameStatsPath(SPY, 'ABCD')).toBe('/spy/ABCD/stats');
  });

  it.each([
    ['/spy', { game: SPY, code: '', stats: false }],
    ['/spy/', { game: SPY, code: '', stats: false }],
    ['/spy/ABCD', { game: SPY, code: 'ABCD', stats: false }],
    ['/spy/abcd/', { game: SPY, code: 'abcd', stats: false }],
    ['/spy/ABCD/stats', { game: SPY, code: 'ABCD', stats: true }],
    ['/spy/ABCD/stats/', { game: SPY, code: 'ABCD', stats: true }],
    ['/who', { game: WHO, code: '', stats: false }],
    ['/who/ABCD', { game: WHO, code: 'ABCD', stats: false }],
  ])('%s is read', (path, route) => {
    expect(parseGamePath(path)).toEqual(route);
  });

  it.each(['/', '/whom', '/spyware', '/packs', '/spy/ABCD/other', '/spy/ABCD/stats/more'])(
    '%s is not a page of a game',
    (path) => expect(parseGamePath(path)).toBeNull(),
  );

  it('are different, and so are the ids', () => {
    expect(new Set(GAMES.map((game) => game.path)).size).toBe(GAMES.length);
    expect(new Set(GAMES.map((game) => game.id)).size).toBe(GAMES.length);
  });

  it('are found by the id a room sends; an unknown one is not a game', () => {
    for (const game of GAMES) expect(gameById(game.id)).toBe(game);
    expect(gameById('chess')).toBeUndefined();
  });
});
