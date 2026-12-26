import { describe, expect, it } from 'vitest';
import { count, countEn, plural } from './plural';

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
    expect(plural(n, ['голос', 'голоса', 'голосов'])).toBe(word);
  });

  it('puts the number in front, English too', () => {
    expect([1, 2, 5].map((n) => count(n, ['слово', 'слова', 'слів']))).toEqual(['1 слово', '2 слова', '5 слів']);
    expect([0, 1, 2].map((n) => countEn(n, 'vote'))).toEqual(['0 votes', '1 vote', '2 votes']);
  });
});
