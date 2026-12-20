// The text format of a pack: how players write packs and share them.
//
//   # Мои локации                  ← title (a line starting with one #)
//   ## Транспорт                   ← category for the lines below (optional)
//   Подводная лодка: капитан, кок  ← a location with roles
//   Самолёт: пилот, стюардесса
//   ## Отдых
//   Пляж: спасатель, турист
//
// In a words pack every line is just a word (no colon). Pure functions, used by the editor
// (preview while typing) and by import; the server checks the result with the schema again.
import type { PackLang, PackType } from './packLimits.js';
import { checkPack, textKey, type PackInput, type PackItem } from './packs.js';

/** A message about one line of the text (null: about the pack as a whole). */
export interface PackTextMessage {
  line: number | null;
  message: string;
}

export interface PackTextResult {
  /** Detected (any roles → locations), or the one asked for. */
  type: PackType;
  title: string | null;
  /** What was understood, with its line: for the preview, even when there are errors. */
  items: (PackItem & { line: number })[];
  /** Nothing here → `pack` is ready to save. */
  errors: PackTextMessage[];
  /** Fixed on the way, not errors: repeats that were dropped. */
  notes: PackTextMessage[];
  pack: PackInput | null;
}

export interface ParsePackTextOptions {
  /** Switch the type by hand: as words, roles are ignored; as locations, every line needs roles. */
  type?: PackType;
  lang?: PackLang;
}

/** Trims and turns runs of spaces and tabs into one space. */
function tidy(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

export function parsePackText(text: string, options: ParsePackTextOptions = {}): PackTextResult {
  const errors: PackTextMessage[] = [];
  const notes: PackTextMessage[] = [];
  let title: string | null = null;
  let titleLine: number | null = null;
  let category: string | undefined;
  /** Every item line as written; the type decides later what to keep. */
  const parsed: { line: number; text: string; roles: string[] | null; category?: string }[] = [];
  const seen = new Map<string, number>(); // textKey → first line

  text.split(/\r\n|\r|\n/).forEach((raw, index) => {
    const line = index + 1;
    const content = tidy(raw);
    if (content === '') return;

    if (content.startsWith('##')) {
      const name = tidy(content.slice(2));
      if (name === '') errors.push({ line, message: 'Пустая категория: напиши её после ##' });
      category = name || undefined;
      return;
    }
    if (content.startsWith('#')) {
      if (titleLine !== null) {
        errors.push({ line, message: `Название уже есть в строке ${titleLine}` });
        return;
      }
      title = tidy(content.slice(1));
      titleLine = line;
      return;
    }

    const colon = content.indexOf(':');
    const itemText = colon === -1 ? content : tidy(content.slice(0, colon));
    let roles: string[] | null = null;
    if (colon !== -1) {
      const all = content
        .slice(colon + 1)
        .split(',')
        .map(tidy)
        .filter((role) => role !== '');
      roles = all.filter((role, i) => all.findIndex((r) => textKey(r) === textKey(role)) === i);
      if (roles.length < all.length) notes.push({ line, message: 'Повторы ролей убраны' });
    }

    const key = textKey(itemText);
    const first = seen.get(key);
    if (first !== undefined) {
      notes.push({ line, message: `«${itemText}» уже есть в строке ${first} — пропущено` });
      return;
    }
    seen.set(key, line);
    parsed.push({ line, text: itemText, roles, ...(category ? { category } : {}) });
  });

  const type: PackType = options.type ?? (parsed.some((p) => p.roles !== null) ? 'locations' : 'words');
  const items = parsed.map(({ line, text: itemText, roles, category: itemCategory }) => {
    const base = { text: itemText, ...(itemCategory ? { category: itemCategory } : {}) };
    return type === 'locations' ? { ...base, roles: roles ?? [], line } : { ...base, line };
  });

  if (title === null) errors.push({ line: null, message: 'Нет названия: первой строкой напиши «# Название»' });
  if (type === 'locations') {
    for (const item of parsed) {
      if (item.roles === null) {
        errors.push({ line: item.line, message: 'У локации нужны роли: «Место: роль, роль»' });
      } else if (item.roles.length === 0) {
        errors.push({ line: item.line, message: 'После двоеточия нужны роли через запятую' });
      }
    }
  }

  // The rest (lengths, counts, forbidden characters) is the schema's job; point at the line.
  const candidate = {
    type,
    title: title ?? '',
    lang: options.lang ?? 'ru',
    items: items.map(({ line: _line, ...item }) => item),
  };
  const checked = checkPack(candidate);
  if (!checked.ok) {
    const reported = new Set(errors.map((e) => `${e.line}`));
    for (const issue of checked.issues) {
      const [field, index] = issue.path.split('.');
      let line: number | null = null;
      if (field === 'title') {
        if (title === null) continue; // already said: no title
        line = titleLine;
      } else if (field === 'items' && index !== undefined) {
        line = items[Number(index)]?.line ?? null;
        if (line !== null && reported.has(`${line}`)) continue; // one message per line is enough
      }
      errors.push({ line, message: issue.message });
    }
  }
  errors.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));

  return { type, title, items, errors, notes, pack: errors.length === 0 && checked.ok ? checked.pack : null };
}

/**
 * The pack as text: title, the items without a category, then each category with its items
 * (in the order they first appear). Parsing this text gives the same pack back.
 */
export function packToText(pack: Pick<PackInput, 'type' | 'title' | 'items'>): string {
  const groups = new Map<string, PackItem[]>();
  for (const item of pack.items) {
    const key = item.category ?? '';
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const lines = [`# ${pack.title}`];
  const uncategorized = groups.get('') ?? [];
  groups.delete('');
  const itemLine = (item: PackItem) =>
    pack.type === 'locations' && 'roles' in item ? `${item.text}: ${item.roles.join(', ')}` : item.text;

  lines.push(...uncategorized.map(itemLine));
  for (const [name, items] of groups) {
    lines.push('', `## ${name}`, ...items.map(itemLine));
  }
  return `${lines.join('\n')}\n`;
}
