import { describe, expect, it } from 'vitest';
import { MAX_CUSTOM_SETS } from '@party/shared';
import { createRoom } from '../../core/rooms.js';
import { player, testCatalog } from './catalog.fixture.js';
import { addCustomSet, inRound, join, toRoomView, updateSettings } from './room.fixture.js';
import type { LocationSet, WordSet } from './content.js';
import { newSpySlot, type Round, type SpyRoom } from './state.js';
import { defaultSettings, parseSettingsPatch, restoreSettings, type CustomSet } from './settings.js';

function lobby(): SpyRoom {
  const room = createRoom('ABCD', player('host', 'Host'), newSpySlot(defaultSettings(testCatalog)));
  const result = join(room, player('guest', 'Guest'));
  if (!result.ok) throw new Error(result.error);
  return result.room;
}

describe('defaultSettings', () => {
  it('leaves out the sets that are off by default, unless there are no others', () => {
    const off = (id: string) => ({ ...testCatalog.sets.find((s) => s.id === id)!, offByDefault: true });
    const [alpha] = testCatalog.sets;
    const some = { ...testCatalog, sets: [alpha!, off('beta')] };
    expect(defaultSettings(some).locationSetIds).toEqual(['alpha']);
    expect(defaultSettings({ ...some, sets: [off('beta')] }).locationSetIds).toEqual(['beta']);
    // A company room that lost its sets opens with the default ones; a chosen one that is off comes back.
    expect(restoreSettings({ locationSetIds: ['gone'] }, some, []).settings.locationSetIds).toEqual(['alpha']);
    expect(restoreSettings({ locationSetIds: ['beta'] }, some, []).settings.locationSetIds).toEqual(['beta']);
  });

  it('uses locations, 8 minutes and every set of both kinds', () => {
    expect(defaultSettings(testCatalog)).toEqual({
      mode: 'locations',
      difficulty: 'normal',
      online: false,
      roundMinutes: 8,
      locationSetIds: ['alpha', 'beta', 'gamma'],
      wordSetIds: ['fruit', 'tools'],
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
    expect(result.ok && result.room.game.settings).toEqual({
      mode: 'locations',
      difficulty: 'normal',
      online: false,
      roundMinutes: 10,
      locationSetIds: ['beta'],
      wordSetIds: ['fruit', 'tools'],
    });
  });

  it('keeps fields that are not in the patch', () => {
    const result = updateSettings(lobby(), 'host', { roundMinutes: 6 }, testCatalog);
    expect(result.ok && result.room.game.settings.locationSetIds).toEqual(['alpha', 'beta', 'gamma']);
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
    const room = inRound(lobby(), { startedAt: 0, names: {}, packs: [], endsAt: 1, durationMs: 1, firstAskerId: 'host', askerId: 'host', askedById: null, askingId: null, turns: [], online: false, feed: [], waitingForId: null, lastMessageAt: {}, mode: 'locations', difficulty: 'normal', location: 'A1', category: 'Альфа', spyId: 'guest', roles: { host: 'R1' }, choices: ['A1'], votes: {}, lastChance: null });
    expect(updateSettings(room, 'host', { roundMinutes: 6 }, testCatalog)).toEqual({
      ok: false,
      error: 'GAME_IN_PROGRESS',
    });
  });

  it('does not change the original room', () => {
    const room = lobby();
    updateSettings(room, 'host', { roundMinutes: 6 }, testCatalog);
    expect(room.game.settings.roundMinutes).toBe(8);
  });
});

describe("addCustomSet (a host's own pack in the room)", () => {
  const addLocations = (room: SpyRoom, who: string, set: LocationSet) => addCustomSet(room, who, { type: 'locations', set });
  const own = (id: string, name = 'Мой пак'): LocationSet => ({
    id,
    name,
    locations: [{ name: 'Чердак', roles: ['Призрак'], category: 'Мой пак' }],
  });

  it('copies the pack into the room and chooses it, after the built-in sets', () => {
    const result = addLocations(lobby(), 'host', own('mine'));
    if (!result.ok) throw new Error(result.error);
    expect(result.room.game.memory.customSets).toEqual([own('mine')]);
    expect(result.room.game.settings.locationSetIds).toEqual(['alpha', 'beta', 'gamma', 'mine']);
  });

  it('shows everyone its name and size, never its locations', () => {
    const result = addLocations(lobby(), 'host', own('mine'));
    if (!result.ok) throw new Error(result.error);
    const view = toRoomView(result.room, 'guest');
    expect(view.customSets).toEqual([{ id: 'mine', name: 'Мой пак', locationCount: 1 }]);
    expect(JSON.stringify(view)).not.toContain('Чердак');
    expect(JSON.stringify(view)).not.toContain('Призрак');
  });

  it('lets the host switch it off and on like a built-in set', () => {
    const added = addLocations(lobby(), 'host', own('mine'));
    if (!added.ok) throw new Error(added.error);
    const onlyMine = updateSettings(added.room, 'host', { locationSetIds: ['mine'] }, testCatalog);
    if (!onlyMine.ok) throw new Error(onlyMine.error);
    expect(onlyMine.room.game.settings.locationSetIds).toEqual(['mine']);
    const back = updateSettings(onlyMine.room, 'host', { locationSetIds: ['mine', 'beta'] }, testCatalog);
    if (!back.ok) throw new Error(back.error);
    expect(back.room.game.settings.locationSetIds).toEqual(['beta', 'mine']);
    // A pack that was never brought into this room can't be chosen.
    expect(updateSettings(lobby(), 'host', { locationSetIds: ['mine'] }, testCatalog)).toEqual({
      ok: false,
      error: 'INVALID_SETTINGS',
    });
  });

  it('takes a fresh copy when the same pack is added again, in the same place', () => {
    let room = lobby();
    for (const set of [own('a', 'А'), own('b', 'Б'), own('a', 'А новый')]) {
      const result = addLocations(room, 'host', set);
      if (!result.ok) throw new Error(result.error);
      room = result.room;
    }
    expect(room.game.memory.customSets.map((s) => s.name)).toEqual(['А новый', 'Б']);
  });

  it(`refuses the guest, a round in progress, and more than ${MAX_CUSTOM_SETS} packs`, () => {
    expect(addLocations(lobby(), 'guest', own('x'))).toEqual({ ok: false, error: 'NOT_HOST' });

    let room = lobby();
    for (let i = 0; i < MAX_CUSTOM_SETS; i++) {
      const result = addLocations(room, 'host', own(`p${i}`));
      if (!result.ok) throw new Error(result.error);
      room = result.room;
    }
    expect(addLocations(room, 'host', own('one-more'))).toEqual({ ok: false, error: 'TOO_MANY_PACKS' });
    expect(addLocations(room, 'host', own('p0')).ok).toBe(true); // a fresh copy is not one more

    const playing = inRound(lobby(), {} as Round);
    expect(addLocations(playing, 'host', own('x'))).toEqual({ ok: false, error: 'GAME_IN_PROGRESS' });
  });
});

describe('words mode settings', () => {
  it('switches the mode and keeps the choice of sets of both kinds', () => {
    const toWords = updateSettings(lobby(), 'host', { mode: 'words', wordSetIds: ['tools'] }, testCatalog);
    if (!toWords.ok) throw new Error(toWords.error);
    expect(toWords.room.game.settings).toMatchObject({ mode: 'words', wordSetIds: ['tools'] });
    const back = updateSettings(toWords.room, 'host', { mode: 'locations' }, testCatalog);
    if (!back.ok) throw new Error(back.error);
    expect(back.room.game.settings).toMatchObject({
      mode: 'locations',
      locationSetIds: ['alpha', 'beta', 'gamma'],
      wordSetIds: ['tools'],
    });
  });

  it('refuses an unknown mode, unknown or no word sets, and words with nothing to deal', () => {
    for (const patch of [{ mode: 'cards' }, { wordSetIds: ['alpha'] }, { wordSetIds: [] }, { wordSetIds: 'fruit' }]) {
      expect(updateSettings(lobby(), 'host', patch, testCatalog)).toEqual({ ok: false, error: 'INVALID_SETTINGS' });
    }
    const noWords = { ...testCatalog, wordSets: [] };
    const room = createRoom('ABCD', player('host', 'Host'), newSpySlot(defaultSettings(noWords)));
    expect(updateSettings(room, 'host', { mode: 'words' }, noWords)).toEqual({ ok: false, error: 'INVALID_SETTINGS' });
  });

  it('brings an own words pack into the word sets, counting it against the same limit', () => {
    const set = { id: 'mine', name: 'Дача', words: [{ text: 'Чердак', category: 'Дача' }] };
    const added = addCustomSet(lobby(), 'host', { type: 'words', set });
    if (!added.ok) throw new Error(added.error);
    expect(added.room.game.memory.customWordSets).toEqual([set]);
    expect(added.room.game.memory.customSets).toEqual([]);
    expect(added.room.game.settings.wordSetIds).toEqual(['fruit', 'tools', 'mine']);
    expect(toRoomView(added.room, 'guest').customWordSets).toEqual([{ id: 'mine', name: 'Дача', wordCount: 1 }]);

    let room = added.room;
    for (let i = 1; i < MAX_CUSTOM_SETS; i++) {
      const result = addCustomSet(room, 'host', {
        type: 'locations',
        set: { id: `l${i}`, name: 'Л', locations: [{ name: 'X', roles: ['Y'], category: 'Л' }] },
      });
      if (!result.ok) throw new Error(result.error);
      room = result.room;
    }
    expect(addCustomSet(room, 'host', { type: 'words', set: { ...set, id: 'more' } })).toEqual({
      ok: false,
      error: 'TOO_MANY_PACKS',
    });
  });
});

describe('restoreSettings (a company room opening again)', () => {
  const ownLocations: LocationSet = {
    id: 'own-loc',
    name: 'Наши места',
    locations: [{ name: 'Дача', roles: ['Хозяин'], category: 'Наши места' }],
  };
  const ownWords: WordSet = { id: 'own-words', name: 'Наши слова', words: [{ text: 'Шашлык', category: 'Еда' }] };
  const ownPacks: CustomSet[] = [
    { type: 'locations', set: ownLocations },
    { type: 'words', set: ownWords },
  ];

  it('gives back what was saved', () => {
    const saved = {
      mode: 'words',
      difficulty: 'hard',
      online: true,
      roundMinutes: 10,
      locationSetIds: ['beta'],
      wordSetIds: ['tools'],
    };
    expect(restoreSettings(saved, testCatalog, [])).toEqual({ settings: saved, customSets: [], customWordSets: [] });
  });

  it('opens with the defaults when nothing (or nothing readable) was saved', () => {
    for (const stored of [null, undefined, 'words', 42, [], {}]) {
      expect(restoreSettings(stored, testCatalog, ownPacks)).toEqual({
        settings: defaultSettings(testCatalog),
        customSets: [],
        customWordSets: [],
      });
    }
  });

  it('takes the good fields and the default for each wrong one', () => {
    const { settings } = restoreSettings(
      { mode: 'chess', difficulty: 'hard', online: 'yes', roundMinutes: 7, locationSetIds: 'alpha', wordSetIds: [1, 'fruit'] },
      testCatalog,
      [],
    );
    expect(settings).toEqual({ ...defaultSettings(testCatalog), difficulty: 'hard', wordSetIds: ['fruit'] });
  });

  it('skips sets that are gone; none left of a kind: every built-in set of it', () => {
    const { settings } = restoreSettings(
      { locationSetIds: ['gamma', 'removed', 'alpha', 'alpha'], wordSetIds: ['removed'] },
      testCatalog,
      [],
    );
    expect(settings.locationSetIds).toEqual(['alpha', 'gamma']); // catalog order, each once
    expect(settings.wordSetIds).toEqual(['fruit', 'tools']);
  });

  it("brings back a fresh copy of the owner's packs that were chosen, and nobody else's", () => {
    const restored = restoreSettings(
      {
        mode: 'words',
        locationSetIds: ['own-loc', 'someone-elses', 'alpha'],
        wordSetIds: ['own-words', 'tools'],
      },
      testCatalog,
      ownPacks,
    );
    expect(restored.customSets).toEqual([ownLocations]);
    expect(restored.customWordSets).toEqual([ownWords]);
    expect(restored.settings.locationSetIds).toEqual(['alpha', 'own-loc']);
    expect(restored.settings.wordSetIds).toEqual(['tools', 'own-words']);
  });

  it("does not bring the owner's packs the room had not chosen, or a pack of the wrong kind", () => {
    const restored = restoreSettings({ locationSetIds: ['beta', 'own-words'], wordSetIds: ['own-loc'] }, testCatalog, ownPacks);
    expect(restored.customSets).toEqual([]);
    expect(restored.customWordSets).toEqual([]);
    expect(restored.settings.locationSetIds).toEqual(['beta']);
    expect(restored.settings.wordSetIds).toEqual(['fruit', 'tools']);
  });

  it(`never brings more than ${MAX_CUSTOM_SETS} own packs`, () => {
    const many: CustomSet[] = Array.from({ length: MAX_CUSTOM_SETS + 2 }, (_, i) => ({
      type: 'locations',
      set: { ...ownLocations, id: `own-${i}` },
    }));
    const restored = restoreSettings({ locationSetIds: many.map((p) => p.set.id) }, testCatalog, many);
    expect(restored.customSets).toHaveLength(MAX_CUSTOM_SETS);
  });

  it('falls back to locations when words would have nothing to deal', () => {
    const noWords = { ...testCatalog, wordSets: [] };
    expect(restoreSettings({ mode: 'words', wordSetIds: ['fruit'] }, noWords, []).settings.mode).toBe('locations');
  });
});
