import { describe, expect, it } from 'vitest';
import { MAX_CUSTOM_SETS } from '@party/shared';
import { player, testCatalog } from './catalog.fixture.js';
import type { LocationSet } from './content.js';
import { addPlayer, createRoom, toRoomView, type Room } from './rooms.js';
import { addCustomSet, defaultSettings, parseSettingsPatch, updateSettings } from './settings.js';

function lobby(): Room {
  const room = createRoom('ABCD', player('host', 'Host'), defaultSettings(testCatalog));
  const result = addPlayer(room, player('guest', 'Guest'));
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

describe("addCustomSet (a host's own pack in the room)", () => {
  const own = (id: string, name = 'Мой пак'): LocationSet => ({
    id,
    name,
    locations: [{ name: 'Чердак', roles: ['Призрак'] }],
  });

  it('copies the pack into the room and chooses it, after the built-in sets', () => {
    const result = addCustomSet(lobby(), 'host', own('mine'));
    if (!result.ok) throw new Error(result.error);
    expect(result.room.customSets).toEqual([own('mine')]);
    expect(result.room.settings.locationSetIds).toEqual(['alpha', 'beta', 'gamma', 'mine']);
  });

  it('shows everyone its name and size, never its locations', () => {
    const result = addCustomSet(lobby(), 'host', own('mine'));
    if (!result.ok) throw new Error(result.error);
    const view = toRoomView(result.room, 'guest');
    expect(view.customSets).toEqual([{ id: 'mine', name: 'Мой пак', locationCount: 1 }]);
    expect(JSON.stringify(view)).not.toContain('Чердак');
    expect(JSON.stringify(view)).not.toContain('Призрак');
  });

  it('lets the host switch it off and on like a built-in set', () => {
    const added = addCustomSet(lobby(), 'host', own('mine'));
    if (!added.ok) throw new Error(added.error);
    const onlyMine = updateSettings(added.room, 'host', { locationSetIds: ['mine'] }, testCatalog);
    if (!onlyMine.ok) throw new Error(onlyMine.error);
    expect(onlyMine.room.settings.locationSetIds).toEqual(['mine']);
    const back = updateSettings(onlyMine.room, 'host', { locationSetIds: ['mine', 'beta'] }, testCatalog);
    if (!back.ok) throw new Error(back.error);
    expect(back.room.settings.locationSetIds).toEqual(['beta', 'mine']);
    // A pack that was never brought into this room can't be chosen.
    expect(updateSettings(lobby(), 'host', { locationSetIds: ['mine'] }, testCatalog)).toEqual({
      ok: false,
      error: 'INVALID_SETTINGS',
    });
  });

  it('takes a fresh copy when the same pack is added again, in the same place', () => {
    let room = lobby();
    for (const set of [own('a', 'А'), own('b', 'Б'), own('a', 'А новый')]) {
      const result = addCustomSet(room, 'host', set);
      if (!result.ok) throw new Error(result.error);
      room = result.room;
    }
    expect(room.customSets.map((s) => s.name)).toEqual(['А новый', 'Б']);
  });

  it(`refuses the guest, a round in progress, and more than ${MAX_CUSTOM_SETS} packs`, () => {
    expect(addCustomSet(lobby(), 'guest', own('x'))).toEqual({ ok: false, error: 'NOT_HOST' });

    let room = lobby();
    for (let i = 0; i < MAX_CUSTOM_SETS; i++) {
      const result = addCustomSet(room, 'host', own(`p${i}`));
      if (!result.ok) throw new Error(result.error);
      room = result.room;
    }
    expect(addCustomSet(room, 'host', own('one-more'))).toEqual({ ok: false, error: 'TOO_MANY_PACKS' });
    expect(addCustomSet(room, 'host', own('p0')).ok).toBe(true); // a fresh copy is not one more

    const playing = { ...lobby(), round: {} as Room['round'] };
    expect(addCustomSet(playing, 'host', own('x'))).toEqual({ ok: false, error: 'GAME_IN_PROGRESS' });
  });
});
