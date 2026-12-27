import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RoomView } from '@party/shared';
import { clearSession, loadSession, parseSavedSession, saveSession, sessionToSave, shouldResume } from './session';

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

describe('the place on the phone', () => {
  /** What localStorage holds; `full`: it takes nothing new, like in a phone with no space left. */
  function phone(items: Record<string, string>, full = false) {
    const kept = new Map(Object.entries(items));
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (full) throw new Error('QuotaExceededError');
        kept.set(key, value);
      },
      removeItem: (key: string) => void kept.delete(key),
    });
    return () => Object.fromEntries(kept);
  }
  afterEach(() => vi.unstubAllGlobals());

  const old = JSON.stringify({ ...saved, name: 'Миша' });
  const other = { code: 'WXYZ', playerId: 'p2', sessionToken: 't2' };

  it('is kept, read and cleared', () => {
    const kept = phone({});
    expect(loadSession()).toBeNull();
    saveSession(saved);
    expect(loadSession()).toEqual(saved);
    expect(kept()).toEqual({ 'party:session': JSON.stringify(saved) });
    clearSession();
    expect(kept()).toEqual({});
  });

  it('saved before the update is read, and moved to the new key', () => {
    const kept = phone({ 'spy:session': old });
    expect(loadSession()).toEqual({ ...saved, name: 'Миша' });
    expect(kept()).toEqual({ 'party:session': old });
    expect(loadSession()).toEqual({ ...saved, name: 'Миша' });
  });

  it('saved before the update is not lost when it cannot be moved', () => {
    const kept = phone({ 'spy:session': old }, true);
    expect(loadSession()).toEqual({ ...saved, name: 'Миша' });
    expect(kept()).toEqual({ 'spy:session': old });
  });

  it('the new key wins, and leaving a room leaves nothing of either', () => {
    const kept = phone({ 'spy:session': old, 'party:session': JSON.stringify(other) });
    expect(loadSession()).toEqual(other);
    clearSession();
    expect(kept()).toEqual({});
  });

  it('is nothing when the browser gives no storage', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('SecurityError');
      },
    });
    expect(loadSession()).toBeNull();
  });
});
