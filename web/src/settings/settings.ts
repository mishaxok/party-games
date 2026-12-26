// The player's own settings: how the site looks on this phone. Kept in this browser only,
// nothing to do with the room's settings that the host chooses.
// The colours are in themes.css; public/theme-boot.js applies the saved choice before the first paint.

export const THEMES = ['violet', 'newyear', 'ocean', 'sunset', 'neon'] as const;
export type Theme = (typeof THEMES)[number];

/** auto: light or dark like the phone itself. */
export const SCHEMES = ['auto', 'light', 'dark'] as const;
export type Scheme = (typeof SCHEMES)[number];

export interface PlayerSettings {
  theme: Theme;
  scheme: Scheme;
}

export const DEFAULT_SETTINGS: PlayerSettings = { theme: 'violet', scheme: 'auto' };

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
  const { theme, scheme } = (typeof saved === 'object' && saved !== null ? saved : {}) as Record<string, unknown>;
  return {
    theme: THEMES.find((t) => t === theme) ?? DEFAULT_SETTINGS.theme,
    scheme: SCHEMES.find((s) => s === scheme) ?? DEFAULT_SETTINGS.scheme,
  };
}

export function resolveScheme(scheme: Scheme, phoneIsDark: boolean): 'light' | 'dark' {
  return scheme === 'auto' ? (phoneIsDark ? 'dark' : 'light') : scheme;
}

const phoneDark = () => window.matchMedia('(prefers-color-scheme: dark)');

/** Also what the settings are when localStorage is off: they last until the page is closed. */
let current: PlayerSettings = DEFAULT_SETTINGS;

export const getSettings = () => current;

function apply(settings: PlayerSettings): void {
  current = settings;
  const root = document.documentElement;
  root.dataset.theme = settings.theme;
  root.dataset.scheme = resolveScheme(settings.scheme, phoneDark().matches);
  // The browser's own bar takes the theme's colour too.
  const accent = getComputedStyle(root).getPropertyValue('--accent').trim();
  if (accent) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', accent);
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
