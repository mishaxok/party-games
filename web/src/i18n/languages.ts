import { PACK_LANGS, type PackLang } from '@party/shared';

/** The languages of the site: the same as packs can be in. */
export const LANGS = PACK_LANGS;
export type Lang = PackLang;

/** Each in its own language, so everyone finds theirs whatever is on now. */
export const LANG_NAME: Record<Lang, string> = { ru: 'Русский', uk: 'Українська', en: 'English' };

/** The first of the phone's languages ("uk-UA", "en"…) that we have; none → Russian. */
export function detectLang(preferred: readonly (string | undefined)[]): Lang {
  for (const tag of preferred) {
    const base = tag?.toLowerCase().split('-')[0];
    const lang = LANGS.find((l) => l === base);
    if (lang) return lang;
  }
  return 'ru';
}
