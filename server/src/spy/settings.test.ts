import { describe, expect, it } from 'vitest';
import { testCatalog } from './catalog.fixture.js';
import { addPlayer, createRoom, type Room } from './rooms.js';
import { defaultSettings, parseSettingsPatch, updateSettings } from './settings.js';

function lobby(): Room {
  const room = createRoom('ABCD', { id: 'host', name: 'Host' }, defaultSettings(testCatalog));
  const result = addPlayer(room, { id: 'guest', name: 'Guest' });
  if (!result.ok) throw new Error(result.error);
  return result.room;
}

describe('defaultSettings', () => {
  it('uses 8 minutes and every location set', () => {
    expect(defaultSettings(testCatalog)).toEqual({
      roundMinutes: 8,
      locationSetIds: ['alpha', 'beta', 'gamma'],
    });
  });
});

describe('parseSettingsPatch', () => {
  it('accepts allowed round lengths', () => {
    expect(parseSettingsPatch({ roundMinutes: 6 }, testCatalog)).toEqual({ roundMinutes: 6 });
  });

  it('sorts set ids in catalog order and drops duplicates', () => {
    expect(parseSettingsPatch({ locationSetIds: ['gamma', 'alpha', 'gamma'] }, testCatalog)).toEqual({
      locationSetIds: ['alpha', 'gamma'],
    });
  });

  it('accepts an empty patch', () => {
    expect(parseSettingsPatch({}, testCatalog)).toEqual({});
  });

  it.each([
    ['round length not in the list', { roundMinutes: 7 }],
    ['round length as a string', { roundMinutes: '8' }],
    ['no location sets', { locationSetIds: [] }],
    ['unknown set', { locationSetIds: ['alpha', 'nope'] }],
    ['sets not an array', { locationSetIds: 'alpha' }],
    ['not an object', null],
  ])('rejects %s', (_, patch) => {
    expect(parseSettingsPatch(patch, testCatalog)).toBeNull();
  });
});

describe('updateSettings', () => {
  it('lets the host change settings', () => {
    const result = updateSettings(lobby(), 'host', { roundMinutes: 10, locationSetIds: ['beta'] }, testCatalog);
    expect(result.ok && result.room.settings).toEqual({ roundMinutes: 10, locationSetIds: ['beta'] });
  });

  it('keeps fields that are not in the patch', () => {
    const result = updateSettings(lobby(), 'host', { roundMinutes: 6 }, testCatalog);
    expect(result.ok && result.room.settings.locationSetIds).toEqual(['alpha', 'beta', 'gamma']);
  });

  it('refuses a player who is not the host', () => {
    expect(updateSettings(lobby(), 'guest', { roundMinutes: 6 }, testCatalog)).toEqual({
      ok: false,
      error: 'NOT_HOST',
    });
  });

  it('refuses invalid settings', () => {
    expect(updateSettings(lobby(), 'host', { locationSetIds: [] }, testCatalog)).toEqual({
      ok: false,
      error: 'INVALID_SETTINGS',
    });
  });

  it('refuses changes during a round', () => {
    const room: Room = {
      ...lobby(),
      round: { endsAt: 1, durationMs: 1, firstAskerId: 'host', location: 'A1', spyId: 'guest', roles: { host: 'R1' }, locations: ['A1'], votes: {} },
    };
    expect(updateSettings(room, 'host', { roundMinutes: 6 }, testCatalog)).toEqual({
      ok: false,
      error: 'GAME_IN_PROGRESS',
    });
  });

  it('does not change the original room', () => {
    const room = lobby();
    updateSettings(room, 'host', { roundMinutes: 6 }, testCatalog);
    expect(room.settings.roundMinutes).toBe(8);
  });
});
