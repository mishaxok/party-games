// Pure room-settings logic: defaults, validation of untrusted input, host-only updates.
import {
  DEFAULT_ROUND_MINUTES,
  MAX_CUSTOM_SETS,
  ROUND_MINUTES_OPTIONS,
  type RoomSettings,
  type RoundMinutes,
  type SettingsErrorCode,
} from '@party/shared';
import type { LocationCatalog, LocationSet } from './content.js';
import { roomCatalog, type Room } from './rooms.js';

export type UpdateSettingsOutcome = { ok: true; room: Room } | { ok: false; error: SettingsErrorCode };

/** New rooms: default round length and every location set. */
export function defaultSettings(catalog: LocationCatalog): RoomSettings {
  return {
    roundMinutes: DEFAULT_ROUND_MINUTES,
    locationSetIds: catalog.sets.map((set) => set.id),
  };
}

function isRoundMinutes(value: unknown): value is RoundMinutes {
  return ROUND_MINUTES_OPTIONS.some((option) => option === value);
}

/**
 * Turns a patch from the client (which may be anything) into a valid one,
 * or null if any field is wrong. Set ids come back deduplicated, in catalog order.
 */
export function parseSettingsPatch(
  patch: unknown,
  catalog: LocationCatalog,
): Partial<RoomSettings> | null {
  if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) return null;
  const { roundMinutes, locationSetIds } = patch as Record<string, unknown>;
  const result: Partial<RoomSettings> = {};

  if (roundMinutes !== undefined) {
    if (!isRoundMinutes(roundMinutes)) return null;
    result.roundMinutes = roundMinutes;
  }

  if (locationSetIds !== undefined) {
    if (!Array.isArray(locationSetIds) || locationSetIds.length === 0) return null;
    const known = new Set(catalog.sets.map((set) => set.id));
    if (!locationSetIds.every((id) => typeof id === 'string' && known.has(id))) return null;
    const chosen = new Set<unknown>(locationSetIds);
    result.locationSetIds = catalog.sets.map((set) => set.id).filter((id) => chosen.has(id));
  }

  return result;
}

export function updateSettings(
  room: Room,
  playerId: string,
  patch: unknown,
  catalog: LocationCatalog,
): UpdateSettingsOutcome {
  if (room.hostId !== playerId) return { ok: false, error: 'NOT_HOST' };
  if (room.round) return { ok: false, error: 'GAME_IN_PROGRESS' };
  const valid = parseSettingsPatch(patch, roomCatalog(room, catalog));
  if (!valid) return { ok: false, error: 'INVALID_SETTINGS' };
  return { ok: true, room: { ...room, settings: { ...room.settings, ...valid } } };
}

/**
 * Host only, in the lobby: brings a copy of one of the host's own packs into the room and
 * chooses it. (Checking that the pack really is the host's is the socket's job: it has the token.)
 * Adding a pack that is already here takes its fresh copy.
 */
export function addCustomSet(room: Room, playerId: string, set: LocationSet): UpdateSettingsOutcome {
  if (room.hostId !== playerId) return { ok: false, error: 'NOT_HOST' };
  if (room.round) return { ok: false, error: 'GAME_IN_PROGRESS' };
  const known = room.customSets.some((s) => s.id === set.id);
  if (!known && room.customSets.length >= MAX_CUSTOM_SETS) return { ok: false, error: 'TOO_MANY_PACKS' };

  // A fresh copy keeps its place; a new pack goes last.
  const customSets = known ? room.customSets.map((s) => (s.id === set.id ? set : s)) : [...room.customSets, set];
  const ids = room.settings.locationSetIds.includes(set.id)
    ? room.settings.locationSetIds
    : [...room.settings.locationSetIds, set.id];
  return { ok: true, room: { ...room, customSets, settings: { ...room.settings, locationSetIds: ids } } };
}
