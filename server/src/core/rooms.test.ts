import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { addPlayer, commonView, createRoom, newPlayer, pinRoom, removePlayer, setConnected, type GameSlot } from './rooms.js';

/** A made-up game: the core must work with anything in the slot and never touch it. */
type Slot = GameSlot<{ level: number }, { shown: string[] }, { secret: string }>;
const game: Slot = { settings: { level: 2 }, memory: { shown: ['card'] }, state: { secret: 'pssst' } };
const open = { closed: false, maxPlayers: 3 };

function roomOf(...names: string[]) {
  const [host, ...rest] = names.map((name) => newPlayer(name, name, `token-${name}`));
  let room = createRoom('ABCD', host!, game);
  for (const player of rest) {
    const joined = addPlayer(room, player, open);
    if (!joined.ok) throw new Error(joined.error);
    room = joined.room;
  }
  return room;
}

describe('a room of any game', () => {
  it('leaves the game as it is, whatever happens to the players', () => {
    let room = setConnected(roomOf('a', 'b', 'c'), 'b', false, 1000);
    const pinned = pinRoom(room, 'a', 'Friday', 'hash');
    if (!pinned.ok) throw new Error(pinned.error);
    room = removePlayer(pinned.room, 'a')!;
    expect(room.hostId).toBe('b');
    expect(room.game).toBe(game);
  });

  it('asks the game whether a newcomer may come in, and how many fit', () => {
    const late = newPlayer('x', 'x', 'token-x');
    expect(addPlayer(roomOf('a'), late, { closed: true, maxPlayers: 3 })).toEqual({ ok: false, error: 'GAME_IN_PROGRESS' });
    expect(addPlayer(roomOf('a', 'b', 'c'), late, open)).toEqual({ ok: false, error: 'ROOM_FULL' });
  });

  it('shows the players without their tokens, and nothing of the game', () => {
    const view = commonView(roomOf('a', 'b'), 'a');
    expect(Object.keys(view).sort()).toEqual(['code', 'company', 'players']);
    expect(JSON.stringify(view)).not.toMatch(/token-|pssst/);
  });
});

describe('the files of core/', () => {
  const here = new URL('./', import.meta.url);
  const files = readdirSync(here).filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'));
  const spy = readFileSync(new URL('../../../shared/src/spy.ts', import.meta.url), 'utf8');
  const spyNames = [...spy.matchAll(/^export (?:const|function|type|interface) (\w+)/gm)].map((match) => match[1]!);

  it.each(files)('%s knows nothing of "Spy"', (file) => {
    const source = readFileSync(new URL(file, here), 'utf8');
    expect(source).not.toMatch(/spy/i);
    const imports = [...source.matchAll(/import ([^;]*?) from '([^']+)'/g)];
    expect(imports.length).toBeGreaterThan(0);
    for (const [, names, from] of imports) {
      expect(from).not.toMatch(/games\/|stats/);
      expect(names!.match(/\w+/g)!.filter((name) => spyNames.includes(name))).toEqual([]);
    }
  });
});
