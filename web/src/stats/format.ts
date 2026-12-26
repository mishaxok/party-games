// Numbers of the statistics page.
import type { CompanyStats } from '@party/shared';
import type { Lang } from '../i18n/languages';

/** 0.6667 → "67%". */
export function percent(share: number): string {
  return `${Math.round(share * 100)}%`;
}

/** 1.4 → "1,4" ("1.4" in English); 2 → "2". */
export function decimal(n: number, lang: Lang): string {
  return n.toLocaleString(lang, { maximumFractionDigits: 1 });
}

/**
 * The hardest items (the list comes hardest first) and the easiest (easiest first), at most
 * `count` each and never the same item in both.
 */
export function hardestAndEasiest<T>(items: readonly T[], count = 3): { hardest: T[]; easiest: T[] } {
  const hardest = items.slice(0, Math.min(count, Math.ceil(items.length / 2)));
  const easiest = items.slice(hardest.length).reverse().slice(0, count);
  return { hardest, easiest };
}

export type StatsItem = CompanyStats['items'][number];
