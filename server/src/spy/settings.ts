// Pure room-settings logic: defaults, validation of untrusted input, host-only updates.
import {
  DEFAULT_ROUND_MINUTES,
  ROUND_MINUTES_OPTIONS,
  type RoomSettings,
  type RoundMinutes,
  type SettingsErrorCode,
} from '@party/shared';
import type { LocationCatalog } from './content.js';
import type { Room } from './rooms.js';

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
  const valid = parseSettingsPatch(patch, catalog);
  if (!valid) return { ok: false, error: 'INVALID_SETTINGS' };
  return { ok: true, room: { ...room, settings: { ...room.settings, ...valid } } };
}
