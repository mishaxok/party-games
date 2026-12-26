// The texts of the statistics page, loaded with that page only.
import { useLang } from '../../i18n';
import type { Lang } from '../../i18n/languages';
import { en } from './en';
import { ru, type StatsTexts } from './ru';
import { uk } from './uk';

const TEXTS: Record<Lang, StatsTexts> = { ru, uk, en };

export const useStatsTexts = (): StatsTexts => TEXTS[useLang()];
