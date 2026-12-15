import { describe, expect, it } from 'vitest';
import { parseSavedSession, shouldResume } from './session';

const saved = { code: 'ABCD', playerId: 'p1', sessionToken: 't1' };

describe('parseSavedSession', () => {
  it('reads a saved session', () => {
    expect(parseSavedSession(JSON.stringify(saved))).toEqual(saved);
  });

  it.each([
    ['nothing', null],
    ['empty', ''],
    ['broken JSON', '{"code":'],
    ['not an object', '"ABCD"'],
    ['missing token', JSON.stringify({ code: 'ABCD', playerId: 'p1' })],
    ['wrong types', JSON.stringify({ code: 1, playerId: 'p1', sessionToken: 't1' })],
  ])('ignores %s', (_, raw) => {
    expect(parseSavedSession(raw)).toBeNull();
  });
});

describe('shouldResume', () => {
  it('resumes when the page has no room code', () => {
    expect(shouldResume(saved, '')).toBe(true);
  });

  it('resumes when the link is to the same room, in any case', () => {
    expect(shouldResume(saved, 'abcd')).toBe(true);
  });

  it('follows a fresh invite to another room instead', () => {
    expect(shouldResume(saved, 'WXYZ')).toBe(false);
  });
});
