// The texts of the home page, loaded with that page only.
import { useLang } from '../../i18n';
import type { Lang } from '../../i18n/languages';
import { en } from './en';
import { ru, type HomeTexts } from './ru';
import { uk } from './uk';

const TEXTS: Record<Lang, HomeTexts> = { ru, uk, en };

export const useHomeTexts = (): HomeTexts => TEXTS[useLang()];
export type { HomeTexts };
