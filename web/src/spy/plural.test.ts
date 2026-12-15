import { describe, expect, it } from 'vitest';
import { plural, VOTES } from './plural';

describe('plural', () => {
  it.each([
    [1, 'голос'],
    [2, 'голоса'],
    [4, 'голоса'],
    [5, 'голосов'],
    [11, 'голосов'],
    [12, 'голосов'],
    [21, 'голос'],
    [22, 'голоса'],
    [0, 'голосов'],
  ])('%i %s', (n, word) => {
    expect(plural(n, VOTES)).toBe(word);
  });
});
