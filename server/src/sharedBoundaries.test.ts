import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The room is shared by all games: what it needs from one of them would leak into the others.
describe('the files of shared that all games use', () => {
  it.each([
    ['room.ts', ['./packLimits.js']],
    ['games.ts', []],
  ])('%s imports nothing of a game', (file, allowed) => {
    const source = readFileSync(new URL(`../../shared/src/${file}`, import.meta.url), 'utf8');
    expect([...source.matchAll(/from '([^']+)'/g)].map((match) => match[1])).toEqual(allowed);
  });
});
