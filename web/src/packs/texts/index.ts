// The texts of "My packs", loaded with that page only.
import { useLang } from '../../i18n';
import type { Lang } from '../../i18n/languages';
import { en } from './en';
import { ru, type PackTexts } from './ru';
import { uk } from './uk';

const TEXTS: Record<Lang, PackTexts> = { ru, uk, en };

export const usePackTexts = (): PackTexts => TEXTS[useLang()];
