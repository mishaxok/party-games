import { describe, expect, it } from 'vitest';
import { decimal, hardestAndEasiest, percent } from './format';

describe('statistics numbers', () => {
  it('shares as whole percents', () => {
    expect(percent(0.6)).toBe('60%');
    expect(percent(2 / 3)).toBe('67%');
    expect(percent(0)).toBe('0%');
    expect(percent(1)).toBe('100%');
  });

  it('decimals the way the language writes them, at most one digit', () => {
    expect(decimal(1.4, 'ru')).toBe('1,4');
    expect(decimal(1.4, 'uk')).toBe('1,4');
    expect(decimal(1.4, 'en')).toBe('1.4');
    expect(decimal(2, 'ru')).toBe('2');
    expect(decimal(1 / 3, 'ru')).toBe('0,3');
  });

  it('splits items into the hardest and the easiest without repeats', () => {
    const items = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']; // hardest first
    expect(hardestAndEasiest(items)).toEqual({ hardest: ['a', 'b', 'c'], easiest: ['h', 'g', 'f'] });
    expect(hardestAndEasiest(['a', 'b', 'c', 'd'])).toEqual({ hardest: ['a', 'b'], easiest: ['d', 'c'] });
    expect(hardestAndEasiest(['a', 'b', 'c'])).toEqual({ hardest: ['a', 'b'], easiest: ['c'] });
    expect(hardestAndEasiest(['a'])).toEqual({ hardest: ['a'], easiest: [] });
    expect(hardestAndEasiest([])).toEqual({ hardest: [], easiest: [] });
  });
});
