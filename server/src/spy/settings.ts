// Pure room-settings logic: defaults, validation of untrusted input, host-only updates.
import {
  DEFAULT_ROUND_MINUTES,
  MAX_CUSTOM_SETS,
  ROUND_MINUTES_OPTIONS,
  SPY_DIFFICULTIES,
  SPY_MODES,
  type Pack,
  type RoomSettings,
  type RoundMinutes,
  type SettingsErrorCode,
  type SpyDifficulty,
  type SpyMode,
} from '@party/shared';
import { toLocationSet, toWordSet, type LocationSet, type SpyCatalog, type WordSet } from './content.js';
import { roomCatalog, roundOf, withGame, type SpyRoom } from './rooms.js';

export type UpdateSettingsOutcome = { ok: true; room: SpyRoom } | { ok: false; error: SettingsErrorCode };

/** The sets a new room starts with (all of them, if every one is off by default). */
function defaultIds(sets: readonly { id: string; offByDefault?: boolean }[]): string[] {
  const on = sets.filter((set) => !set.offByDefault);
  return (on.length > 0 ? on : sets).map((set) => set.id);
}

/** New rooms: locations on normal, the default round length and the default sets of both kinds. */
export function defaultSettings(catalog: SpyCatalog): RoomSettings {
  return {
    mode: 'locations',
    difficulty: 'normal',
    online: false,
    roundMinutes: DEFAULT_ROUND_MINUTES,
    locationSetIds: defaultIds(catalog.sets),
    wordSetIds: defaultIds(catalog.wordSets),
  };
}

function isRoundMinutes(value: unknown): value is RoundMinutes {
  return ROUND_MINUTES_OPTIONS.some((option) => option === value);
}

function isMode(value: unknown): value is SpyMode {
  return SPY_MODES.some((mode) => mode === value);
}

function isDifficulty(value: unknown): value is SpyDifficulty {
  return SPY_DIFFICULTIES.some((difficulty) => difficulty === value);
}

/**
 * A non-empty list of known set ids, deduplicated and in catalog order; null if it is anything else.
 */
function parseSetIds(value: unknown, sets: readonly { id: string }[]): string[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const known = new Set(sets.map((set) => set.id));
  if (!value.every((id) => typeof id === 'string' && known.has(id))) return null;
  const chosen = new Set<unknown>(value);
  return sets.map((set) => set.id).filter((id) => chosen.has(id));
}

/**
 * Turns a patch from the client (which may be anything) into a valid one,
 * or null if any field is wrong. Set ids come back deduplicated, in catalog order.
 */
export function parseSettingsPatch(patch: unknown, catalog: SpyCatalog): Partial<RoomSettings> | null {
  if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) return null;
  const { mode, difficulty, online, roundMinutes, locationSetIds, wordSetIds } = patch as Record<string, unknown>;
  const result: Partial<RoomSettings> = {};

  if (mode !== undefined) {
    if (!isMode(mode)) return null;
    result.mode = mode;
  }

  if (difficulty !== undefined) {
    if (!isDifficulty(difficulty)) return null;
    result.difficulty = difficulty;
  }

  if (online !== undefined) {
    if (typeof online !== 'boolean') return null;
    result.online = online;
  }

  if (roundMinutes !== undefined) {
    if (!isRoundMinutes(roundMinutes)) return null;
    result.roundMinutes = roundMinutes;
  }

  if (locationSetIds !== undefined) {
    const ids = parseSetIds(locationSetIds, catalog.sets);
    if (!ids) return null;
    result.locationSetIds = ids;
  }

  if (wordSetIds !== undefined) {
    const ids = parseSetIds(wordSetIds, catalog.wordSets);
    if (!ids) return null;
    result.wordSetIds = ids;
  }

  return result;
}

export function updateSettings(
  room: SpyRoom,
  playerId: string,
  patch: unknown,
  catalog: SpyCatalog,
): UpdateSettingsOutcome {
  if (room.hostId !== playerId) return { ok: false, error: 'NOT_HOST' };
  if (roundOf(room)) return { ok: false, error: 'GAME_IN_PROGRESS' };
  const valid = parseSettingsPatch(patch, roomCatalog(room, catalog));
  if (!valid) return { ok: false, error: 'INVALID_SETTINGS' };
  const settings = { ...room.game.settings, ...valid };
  // Words without a single word set (none built in, none brought) would have nothing to deal.
  if (settings.mode === 'words' && settings.wordSetIds.length === 0) {
    return { ok: false, error: 'INVALID_SETTINGS' };
  }
  return { ok: true, room: withGame(room, { settings }) };
}

/** A copy of one of the host's own packs, ready for the room. */
export type CustomSet = { type: 'locations'; set: LocationSet } | { type: 'words'; set: WordSet };

export function toCustomSet(pack: Pack): CustomSet {
  return pack.type === 'locations'
    ? { type: 'locations', set: toLocationSet(pack) }
    : { type: 'words', set: toWordSet(pack) };
}

/** A fresh copy keeps its place; a new set goes last. */
function withSet<T extends { id: string }>(sets: readonly T[], set: T): T[] {
  return sets.some((s) => s.id === set.id) ? sets.map((s) => (s.id === set.id ? set : s)) : [...sets, set];
}

function withId(ids: readonly string[], id: string): string[] {
  return ids.includes(id) ? [...ids] : [...ids, id];
}

/**
 * Host only, in the lobby: brings a copy of one of the host's own packs into the room and
 * chooses it. (Checking that the pack really is the host's is the socket's job: it has the token.)
 * Adding a pack that is already here takes its fresh copy.
 */
export function addCustomSet(room: SpyRoom, playerId: string, custom: CustomSet): UpdateSettingsOutcome {
  if (room.hostId !== playerId) return { ok: false, error: 'NOT_HOST' };
  if (roundOf(room)) return { ok: false, error: 'GAME_IN_PROGRESS' };
  const { id } = custom.set;
  const { settings, memory } = room.game;
  const { customSets, customWordSets } = memory;
  const known = [...customSets, ...customWordSets].some((s) => s.id === id);
  if (!known && customSets.length + customWordSets.length >= MAX_CUSTOM_SETS) {
    return { ok: false, error: 'TOO_MANY_PACKS' };
  }

  if (custom.type === 'locations') {
    return {
      ok: true,
      room: withGame(room, {
        memory: { ...memory, customSets: withSet(customSets, custom.set) },
        settings: { ...settings, locationSetIds: withId(settings.locationSetIds, id) },
      }),
    };
  }
  return {
    ok: true,
    room: withGame(room, {
      memory: { ...memory, customWordSets: withSet(customWordSets, custom.set) },
      settings: { ...settings, wordSetIds: withId(settings.wordSetIds, id) },
    }),
  };
}

/** A company's room opening again: its saved settings and the packs of its owner they had chosen. */
export interface RestoredSettings {
  settings: RoomSettings;
  customSets: LocationSet[];
  customWordSets: WordSet[];
}

/** The strings of an array, each once, in order; [] for anything that isn't an array. */
function idList(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === 'string'))] : [];
}

/** The chosen ids that `sets` still has, in the order of `sets`; `fallback` if none is left. */
function chosenIds(chosen: readonly string[], sets: readonly { id: string }[], fallback: string[]) {
  const wanted = new Set(chosen);
  const ids = sets.filter((set) => wanted.has(set.id)).map((set) => set.id);
  return ids.length > 0 ? ids : fallback;
}

/**
 * The settings a company's room opens with again (saved by companies/store.ts saveSettings).
 * What was saved is not trusted (an older version may have written it, a pack may be gone):
 * every field that is wrong falls back to the default, sets that are gone are skipped, and if
 * no set of a kind is left, the default ones of that kind are chosen.
 * Of the players' own packs, only the company owner's (`ownPacks`) come back, in a fresh copy:
 * a pack another host brought stays theirs, as with room:addPack.
 */
export function restoreSettings(
  stored: unknown,
  catalog: SpyCatalog,
  ownPacks: readonly CustomSet[],
): RestoredSettings {
  const defaults = defaultSettings(catalog);
  const saved =
    typeof stored === 'object' && stored !== null && !Array.isArray(stored) ? (stored as Record<string, unknown>) : {};
  const locationIds = idList(saved.locationSetIds);
  const wordIds = idList(saved.wordSetIds);

  // The owner's packs the room had chosen, in the order they were added.
  const ownLocations = new Map<string, LocationSet>();
  const ownWords = new Map<string, WordSet>();
  for (const pack of ownPacks) {
    if (pack.type === 'locations') ownLocations.set(pack.set.id, pack.set);
    else ownWords.set(pack.set.id, pack.set);
  }
  const customSets = locationIds.flatMap((id) => ownLocations.get(id) ?? []).slice(0, MAX_CUSTOM_SETS);
  const customWordSets = wordIds
    .flatMap((id) => ownWords.get(id) ?? [])
    .slice(0, MAX_CUSTOM_SETS - customSets.length);

  const settings: RoomSettings = {
    mode: isMode(saved.mode) ? saved.mode : defaults.mode,
    difficulty: isDifficulty(saved.difficulty) ? saved.difficulty : defaults.difficulty,
    online: typeof saved.online === 'boolean' ? saved.online : defaults.online,
    roundMinutes: isRoundMinutes(saved.roundMinutes) ? saved.roundMinutes : defaults.roundMinutes,
    locationSetIds: chosenIds(locationIds, [...catalog.sets, ...customSets], defaults.locationSetIds),
    wordSetIds: chosenIds(wordIds, [...catalog.wordSets, ...customWordSets], defaults.wordSetIds),
  };
  // Words without a single word set would have nothing to deal (as in updateSettings).
  if (settings.mode === 'words' && settings.wordSetIds.length === 0) settings.mode = 'locations';
  return { settings, customSets, customWordSets };
}
