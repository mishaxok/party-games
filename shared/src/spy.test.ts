import { describe, expect, it } from 'vitest';
import { spyHint } from './spy.js';

describe('spyHint: what the spy sees (SPEC 2.2)', () => {
  it.each([
    ['locations', 'easy', { category: true, list: true }],
    ['locations', 'normal', { category: false, list: true }],
    ['locations', 'hard', { category: false, list: false }],
    ['words', 'easy', { category: true, list: true }],
    ['words', 'normal', { category: true, list: false }],
    ['words', 'hard', { category: false, list: false }],
  ] as const)('%s on %s', (mode, difficulty, hint) => {
    expect(spyHint(mode, difficulty)).toEqual(hint);
  });
});
