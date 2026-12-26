// The player's own settings: the language and how the site looks on this phone. Kept in this browser only,
// nothing to do with the room's settings that the host chooses.
// The colours are in themes.css, fonts and text sizes in fonts.css; public/theme-boot.js applies the saved choice before the first paint.

import { detectLang, LANGS, type Lang } from '../i18n/languages';

export const THEMES = ['violet', 'newyear', 'ocean', 'sunset', 'neon'] as const;
export type Theme = (typeof THEMES)[number];

/** auto: light or dark like the phone itself. */
export const SCHEMES = ['auto', 'light', 'dark'] as const;
export type Scheme = (typeof SCHEMES)[number];

/** The first two are the phone's own fonts, the others are downloaded when chosen (fonts.css). */
export const FONTS = ['system', 'serif', 'round', 'hand', 'pixel'] as const;
export type Font = (typeof FONTS)[number];

export const TEXT_SIZES = ['normal', 'large', 'huge'] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

export interface PlayerSettings {
  theme: Theme;
  scheme: Scheme;
  font: Font;
  size: TextSize;
  /** Both are only about this phone (sound/play.ts). */
  sound: boolean;
  vibration: boolean;
  /** null: not chosen, the phone's own language. */
  lang: Lang | null;
}

export const DEFAULT_SETTINGS: PlayerSettings = {
  theme: 'violet',
  scheme: 'auto',
  font: 'system',
  size: 'normal',
  // Off until the player asks for them: a phone that suddenly beeps at the table is a nuisance.
  sound: false,
  vibration: true,
  lang: null,
};

/** The same key as in public/theme-boot.js. */
export const SETTINGS_KEY = 'party:settings';

/** Reads what localStorage had; anything missing or unknown becomes the default. */
export function parseSettings(raw: string | null): PlayerSettings {
  let saved: unknown;
  try {
    saved = JSON.parse(raw ?? 'null');
  } catch {
    saved = null;
  }
  const { theme, scheme, font, size, sound, vibration, lang } = (typeof saved === 'object' && saved !== null ? saved : {}) as Record<string, unknown>;
  return {
    theme: THEMES.find((t) => t === theme) ?? DEFAULT_SETTINGS.theme,
    scheme: SCHEMES.find((s) => s === scheme) ?? DEFAULT_SETTINGS.scheme,
    font: FONTS.find((f) => f === font) ?? DEFAULT_SETTINGS.font,
    size: TEXT_SIZES.find((s) => s === size) ?? DEFAULT_SETTINGS.size,
    sound: typeof sound === 'boolean' ? sound : DEFAULT_SETTINGS.sound,
    vibration: typeof vibration === 'boolean' ? vibration : DEFAULT_SETTINGS.vibration,
    lang: LANGS.find((l) => l === lang) ?? null,
  };
}

export function resolveScheme(scheme: Scheme, phoneIsDark: boolean): 'light' | 'dark' {
  return scheme === 'auto' ? (phoneIsDark ? 'dark' : 'light') : scheme;
}

const phoneDark = () => window.matchMedia('(prefers-color-scheme: dark)');

/** Also what the settings are when localStorage is off: they last until the page is closed. */
let current: PlayerSettings = DEFAULT_SETTINGS;

export const getSettings = () => current;

/** What the site speaks now: chosen here, or the phone's language, or Russian. */
export const getLang = (): Lang => current.lang ?? detectLang(navigator.languages ?? [navigator.language]);

const listeners = new Set<() => void>();

/** For useSyncExternalStore; returns how to stop listening. */
export function onSettingsChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function apply(settings: PlayerSettings): void {
  current = settings;
  const root = document.documentElement;
  root.lang = getLang(); // screen readers and hyphenation
  root.dataset.theme = settings.theme;
  root.dataset.font = settings.font;
  root.dataset.size = settings.size;
  root.dataset.scheme = resolveScheme(settings.scheme, phoneDark().matches);
  // The browser's own bar takes the theme's colour too.
  const accent = getComputedStyle(root).getPropertyValue('--accent').trim();
  if (accent) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', accent);
  for (const listener of listeners) listener();
}

export function changeSettings(settings: PlayerSettings): void {
  apply(settings);
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Can't remember it: the choice works until the page is closed.
  }
}

/** Once, before the first render. */
export function startSettings(): void {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(SETTINGS_KEY);
  } catch {
    // No localStorage: the defaults.
  }
  apply(parseSettings(raw));
  // The phone went dark for the night, or the theme was changed in another tab.
  phoneDark().addEventListener?.('change', () => apply(current));
  window.addEventListener('storage', (e) => {
    if (e.key === SETTINGS_KEY) apply(parseSettings(e.newValue));
  });
}
