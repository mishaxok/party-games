import { describe, expect, it } from 'vitest';
import type { RoomView } from '@party/shared';
import { parseSavedSession, sessionToSave, shouldResume } from './session';

const saved = { code: 'ABCD', playerId: 'p1', sessionToken: 't1' };

describe('parseSavedSession', () => {
  it('reads a saved session', () => {
    expect(parseSavedSession(JSON.stringify(saved))).toEqual(saved);
  });

  it('reads the name it came in with, and sessions saved before the name was kept', () => {
    const named = { ...saved, name: 'Миша' };
    expect(parseSavedSession(JSON.stringify(named))).toEqual(named);
    expect(parseSavedSession(JSON.stringify({ ...saved, name: 42 }))).toEqual(saved);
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

describe('sessionToSave', () => {
  const result = (players: { id: string; name: string }[]) => ({
    ok: true as const,
    playerId: 'p1',
    sessionToken: 't1',
    room: { code: 'ABCD', players: players.map((p) => ({ ...p, isHost: false, connected: true })) } as RoomView,
    locationSets: [],
    wordSets: [],
  });

  it('keeps the place and the name of this player', () => {
    const players = [
      { id: 'p0', name: 'Аня' },
      { id: 'p1', name: 'Миша' },
    ];
    expect(sessionToSave(result(players))).toEqual({ ...saved, name: 'Миша' });
  });

  it('keeps the place even if the player is somehow not in the list', () => {
    expect(sessionToSave(result([]))).toEqual(saved);
  });
});
