// Pure room-settings logic: defaults, validation of untrusted input, host-only updates.
import {
  DEFAULT_ROUND_MINUTES,
  MAX_CUSTOM_SETS,
  ROUND_MINUTES_OPTIONS,
  SPY_DIFFICULTIES,
  SPY_MODES,
  type RoomSettings,
  type RoundMinutes,
  type SettingsErrorCode,
  type SpyDifficulty,
  type SpyMode,
} from '@party/shared';
import type { LocationSet, SpyCatalog, WordSet } from './content.js';
import { roomCatalog, type Room } from './rooms.js';

export type UpdateSettingsOutcome = { ok: true; room: Room } | { ok: false; error: SettingsErrorCode };

/** New rooms: locations on normal, the default round length and every set of both kinds. */
export function defaultSettings(catalog: SpyCatalog): RoomSettings {
  return {
    mode: 'locations',
    difficulty: 'normal',
    online: false,
    roundMinutes: DEFAULT_ROUND_MINUTES,
    locationSetIds: catalog.sets.map((set) => set.id),
    wordSetIds: catalog.wordSets.map((set) => set.id),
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
  room: Room,
  playerId: string,
  patch: unknown,
  catalog: SpyCatalog,
): UpdateSettingsOutcome {
  if (room.hostId !== playerId) return { ok: false, error: 'NOT_HOST' };
  if (room.round) return { ok: false, error: 'GAME_IN_PROGRESS' };
  const valid = parseSettingsPatch(patch, roomCatalog(room, catalog));
  if (!valid) return { ok: false, error: 'INVALID_SETTINGS' };
  const settings = { ...room.settings, ...valid };
  // Words without a single word set (none built in, none brought) would have nothing to deal.
  if (settings.mode === 'words' && settings.wordSetIds.length === 0) {
    return { ok: false, error: 'INVALID_SETTINGS' };
  }
  return { ok: true, room: { ...room, settings } };
}

/** A copy of one of the host's own packs, ready for the room. */
export type CustomSet = { type: 'locations'; set: LocationSet } | { type: 'words'; set: WordSet };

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
export function addCustomSet(room: Room, playerId: string, custom: CustomSet): UpdateSettingsOutcome {
  if (room.hostId !== playerId) return { ok: false, error: 'NOT_HOST' };
  if (room.round) return { ok: false, error: 'GAME_IN_PROGRESS' };
  const { id } = custom.set;
  const known = [...room.customSets, ...room.customWordSets].some((s) => s.id === id);
  if (!known && room.customSets.length + room.customWordSets.length >= MAX_CUSTOM_SETS) {
    return { ok: false, error: 'TOO_MANY_PACKS' };
  }

  if (custom.type === 'locations') {
    return {
      ok: true,
      room: {
        ...room,
        customSets: withSet(room.customSets, custom.set),
        settings: { ...room.settings, locationSetIds: withId(room.settings.locationSetIds, id) },
      },
    };
  }
  return {
    ok: true,
    room: {
      ...room,
      customWordSets: withSet(room.customWordSets, custom.set),
      settings: { ...room.settings, wordSetIds: withId(room.settings.wordSetIds, id) },
    },
  };
}
