// The settings of a trip: defaults, checks of what a phone has sent, and 18+, which the host can't decide alone.
import {
  ADULT_LEVEL,
  WHO_FINALS,
  WHO_LANGS,
  WHO_LENGTHS,
  WHO_LEVELS,
  WHO_PACES,
  WHO_PROGRAMS,
  WHO_THEMES,
  type PackLang,
  type SettingsErrorCode,
  type WhoCatalogInfo,
  type WhoErrorCode,
  type WhoLang,
  type WhoSettings,
} from '@party/shared';
import type { GameContext, SlotResult } from '../../core/game.js';
import type { WhoContent } from './content.js';
import type { WhoSlot } from './state.js';

/** The questions for who reads the site in this language. */
export const questionsIn = (lang: PackLang): WhoLang => WHO_LANGS.find((option) => option === lang) ?? 'ru';

export const defaultSettings = (lang: WhoLang = 'ru'): WhoSettings => ({ program: 'trip', jokes: true, whose: true, facts: true, heroTruth: true, remix: true, context: true, camera: true, packIds: [], final: true, finalCard: 'twoTruths', length: 'normal', level: 1, themes: [...WHO_THEMES], pace: 'normal', lang, anonymous: false });

/** One of the options, or undefined if it is anything else. */
const oneOf = <T>(options: readonly T[], value: unknown): T | undefined => options.find((option) => option === value);

/** What a phone sent, which may be anything, as a patch; null if any field is wrong. */
function parsePatch(patch: unknown): Partial<WhoSettings> | null {
  if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) return null;
  const { program, jokes, whose, facts, heroTruth, remix, context, camera, final, finalCard, length, level, themes, pace, lang, anonymous } = patch as Record<string, unknown>;
  const result: Partial<WhoSettings> = {};
  if (program !== undefined && !(result.program = oneOf(WHO_PROGRAMS, program))) return null;
  if (finalCard !== undefined && !(result.finalCard = oneOf(WHO_FINALS, finalCard))) return null;
  if (length !== undefined && !(result.length = oneOf(WHO_LENGTHS, length))) return null;
  if (level !== undefined && (result.level = oneOf(WHO_LEVELS, level)) === undefined) return null;
  if (pace !== undefined && !(result.pace = oneOf(WHO_PACES, pace))) return null;
  if (lang !== undefined && !(result.lang = oneOf(WHO_LANGS, lang))) return null;
  for (const [name, value] of Object.entries({ anonymous, jokes, whose, facts, heroTruth, remix, context, camera, final })) {
    if (value === undefined) continue;
    if (typeof value !== 'boolean') return null;
    result[name as 'anonymous' | 'jokes' | 'whose' | 'facts' | 'heroTruth' | 'remix' | 'context' | 'camera' | 'final'] = value;
  }
  const { packIds } = patch as Record<string, unknown>;
  if (packIds !== undefined) {
    if (!Array.isArray(packIds) || !packIds.every((id) => typeof id === 'string')) return null;
    result.packIds = [...new Set(packIds)];
  }
  if (themes !== undefined) {
    if (!Array.isArray(themes) || !themes.every((theme) => oneOf(WHO_THEMES, theme))) return null;
    result.themes = WHO_THEMES.filter((theme) => themes.includes(theme));
  }
  return result;
}

/**
 * The settings a company has saved. An older version may have written them: a field that is wrong now is the default one.
 * `lang`: of a company that has never played. Saved without a language: the questions were only in Russian.
 */
export function restoreSettings(saved: unknown, lang?: WhoLang): WhoSettings {
  if (typeof saved !== 'object' || saved === null) return defaultSettings(lang);
  const settings = defaultSettings();
  for (const [field, value] of Object.entries(saved)) Object.assign(settings, parsePatch({ [field]: value }));
  return settings;
}

export function changeSettings(slot: WhoSlot, patch: unknown): SlotResult<WhoSlot, SettingsErrorCode> {
  if (slot.state?.phase === 'playing') return { ok: false, error: 'GAME_IN_PROGRESS' };
  const changes = parsePatch(patch);
  if (!changes) return { ok: false, error: 'INVALID_SETTINGS' };
  // A pack is chosen only after it was brought into the room (`addOwnPack`).
  if (changes.packIds && !changes.packIds.every((id) => slot.memory.packs.some((pack) => pack.id === id))) return { ok: false, error: 'INVALID_SETTINGS' };
  const settings = { ...slot.settings, ...changes };
  // Another level is another question: whoever agreed to the old one is asked again.
  const memory = settings.level === slot.settings.level ? slot.memory : { ...slot.memory, adults: [] };
  return { ok: true, slot: { ...slot, settings, memory } };
}

/** "I am 18, I play." Everybody says it for themselves, while the trip has not begun. */
export function confirmAdult(slot: WhoSlot, playerId: string): SlotResult<WhoSlot, WhoErrorCode> {
  if (slot.state?.phase === 'playing') return { ok: false, error: 'GAME_IN_PROGRESS' };
  if (slot.settings.level !== ADULT_LEVEL) return { ok: false, error: 'INVALID_ACTION' };
  if (slot.memory.adults.includes(playerId)) return { ok: true, slot };
  return { ok: true, slot: { ...slot, memory: { ...slot.memory, adults: [...slot.memory.adults, playerId] } } };
}

/** How many players of the room have agreed; null: the level needs no agreement. */
export function adultsOf({ settings, memory }: WhoSlot, players: GameContext['players']): string[] | null {
  if (settings.level !== ADULT_LEVEL || settings.program === 'lies') return null;
  return memory.adults.filter((id) => players.some((p) => p.id === id));
}

export function catalogOf({ stops }: WhoContent): WhoCatalogInfo {
  const count = (theme: string, level: number) => stops.filter((stop) => stop.theme === theme && stop.level <= level).length;
  return { themes: WHO_THEMES.map((id) => ({ id, stops: { 0: count(id, 0), 1: count(id, 1), 2: count(id, 2) } })) };
}
