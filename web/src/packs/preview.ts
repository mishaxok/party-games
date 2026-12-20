import type { PackTextResult } from '@party/shared';

export type PreviewItem = PackTextResult['items'][number] & { hasError: boolean };

export interface PreviewGroup {
  /** null: items written before any "## category". */
  category: string | null;
  items: PreviewItem[];
}

/**
 * The items of a parsed text, grouped the way they will be stored and exported:
 * items without a category first, then each category in order of first appearance.
 * Items on a line with an error are marked, so the preview can show where it is.
 */
export function previewGroups(result: PackTextResult): PreviewGroup[] {
  const errorLines = new Set(result.errors.map((e) => e.line));
  const groups = new Map<string | null, PreviewItem[]>([[null, []]]);
  for (const item of result.items) {
    const key = item.category ?? null;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push({ ...item, hasError: errorLines.has(item.line) });
  }
  return [...groups]
    .map(([category, items]) => ({ category, items }))
    .filter((group) => group.items.length > 0);
}
