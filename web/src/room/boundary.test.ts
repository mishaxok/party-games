import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The common screens are shared by all games: what they knew of one would leak into the others.
describe('the files of room/', () => {
  const here = new URL('./', import.meta.url);
  const files = readdirSync(here).filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file));
  const spy = readFileSync(new URL('../../../shared/src/spy.ts', import.meta.url), 'utf8');
  const spyNames = [...spy.matchAll(/^export (?:const|function|type|interface) (\w+)/gm)].map((match) => match[1]!);

  it('finds the files and the names of the game', () => {
    expect(files).toContain('LobbyScreen.tsx');
    expect(spyNames).toContain('MAX_PLAYERS');
  });

  it.each(files)('%s knows nothing of "Spy"', (file) => {
    const source = readFileSync(new URL(file, here), 'utf8');
    // The one exception: the key that phones saved their place under before there were other games.
    expect(source.replace("'spy:session'", '')).not.toMatch(/spy/i);
    for (const [, names, from] of source.matchAll(/import ([^;]*?) from '([^']+)'/g)) {
      expect(from).not.toMatch(/games\/|packs|stats/);
      expect(names!.match(/\w+/g)!.filter((name) => spyNames.includes(name))).toEqual([]);
    }
  });
});
