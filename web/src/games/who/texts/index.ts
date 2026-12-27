// The texts of "Кто из нас?", loaded with its screens only.
import { getLang } from '../../../settings/settings';
import { useLang } from '../../../i18n';
import type { Lang } from '../../../i18n/languages';
import { en } from './en';
import { ru, type WhoTexts } from './ru';
import { uk } from './uk';

const TEXTS: Record<Lang, WhoTexts> = { ru, uk, en };

export const useWhoTexts = (): WhoTexts => TEXTS[useLang()];

/** Where the common screens ask (screens.tsx): they render again themselves when the language changes. */
export const getWhoTexts = (): WhoTexts => TEXTS[getLang()];
export type { WhoTexts };
