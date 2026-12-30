// The text format of a pack: how players write packs and share them.
//
//   # Мои локации                  ← title (a line starting with one #)
//   ## Транспорт                   ← category for the lines below (optional)
//   Подводная лодка: капитан, кок  ← a location with roles
//   Самолёт: пилот, стюардесса
//   ## Отдых
//   Пляж: спасатель, турист
//
// In a words pack every line is just a word (no colon). In a pack of questions a line is a question:
//
//   Кто из нас опоздает на свою свадьбу?      ← everybody names a player
//   Кот завёл канал. Первый пост: ___         ← a gap: a task for a joke
//   Что {hero} делает в пробке? | Поёт | Спит ← options: the hero chooses, the others guess
//
// Pure functions, used by the editor (preview while typing) and by import; the server checks the
// result with the schema again.
import type { PackLang, PackType } from './packLimits.js';
import { checkPack, textKey, tidyQuestion, type PackInput, type PackIssueCode, type PackItem } from './packs.js';

/** What can be wrong with the text itself; the rest comes from the schema. */
export type PackTextCode = PackIssueCode | 'NO_TITLE' | 'SECOND_TITLE' | 'EMPTY_CATEGORY' | 'REPEATED_ITEM';

/** A remark about one line of the text (null: about the pack as a whole). */
export interface PackTextMessage {
  line: number | null;
  code: PackTextCode;
}

export interface PackTextResult {
  /** Detected (a gap, options or a question mark → questions, any roles → locations), or the one asked for. */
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

/** A line of a pack of questions: the question, then its options after "|". Unchecked. */
export function parseQuestionLine(line: string): { text: string; options?: string[] } {
  const [text = '', ...choices] = tidyQuestion(line).split('|').map(tidy);
  return choices.length > 0 ? { text, options: choices.filter((choice) => choice !== '') } : { text };
}

export const questionLine = ({ text, options }: { text: string; options?: readonly string[] }): string =>
  [text, ...(options ?? [])].join(' | ');

/** Does it look like a question? A colon alone is no sign of a location: a question may have one. */
const isQuestion = (line: string) => /\||_{2,}/.test(line) || (line.endsWith('?') && !line.includes(':'));

/** Trims and turns runs of spaces and tabs into one space. */
function tidy(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

export function parsePackText(text: string, options: ParsePackTextOptions = {}): PackTextResult {
  const lines = text.split(/\r\n|\r|\n/).map(tidy);
  const asked = options.type;
  const withQuestions = asked ? asked === 'questions' : lines.some((line) => !line.startsWith('#') && isQuestion(line));
  const errors: PackTextMessage[] = [];
  const notes: PackTextMessage[] = [];
  let title: string | null = null;
  let titleLine: number | null = null;
  let category: string | undefined;
  /** Every item line as written; the type decides later what to keep. */
  const parsed: { line: number; text: string; roles: string[] | null; options?: string[]; category?: string }[] = [];
  const seen = new Set<string>(); // textKey
  const isRepeat = (itemText: string, line: number) => {
    const key = textKey(itemText);
    if (seen.has(key)) {
      notes.push({ line, code: 'REPEATED_ITEM' });
      return true;
    }
    seen.add(key);
    return false;
  };

  lines.forEach((content, index) => {
    const line = index + 1;
    if (content === '') return;

    if (content.startsWith('##')) {
      const name = tidy(content.slice(2));
      if (name === '') errors.push({ line, code: 'EMPTY_CATEGORY' });
      category = name || undefined;
      return;
    }
    if (content.startsWith('#')) {
      if (titleLine !== null) {
        errors.push({ line, code: 'SECOND_TITLE' });
        return;
      }
      title = tidy(content.slice(1));
      titleLine = line;
      return;
    }

    if (withQuestions) {
      const question = parseQuestionLine(content);
      if (isRepeat(question.text, line)) return;
      parsed.push({ line, ...question, roles: null, ...(category ? { category } : {}) });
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
      if (roles.length < all.length) notes.push({ line, code: 'REPEATED_ROLES' });
    }

    if (isRepeat(itemText, line)) return;
    parsed.push({ line, text: itemText, roles, ...(category ? { category } : {}) });
  });

  const type: PackType = asked ?? (withQuestions ? 'questions' : parsed.some((p) => p.roles !== null) ? 'locations' : 'words');
  const items = parsed.map(({ line, text: itemText, roles, options: choices, category: itemCategory }) => {
    const base = { text: itemText, ...(itemCategory ? { category: itemCategory } : {}) };
    if (type === 'questions') return { ...base, ...(choices ? { options: choices } : {}), line };
    return type === 'locations' ? { ...base, roles: roles ?? [], line } : { ...base, line };
  });

  if (title === null) errors.push({ line: null, code: 'NO_TITLE' });
  if (type === 'locations') {
    for (const item of parsed) {
      if (!item.roles?.length) errors.push({ line: item.line, code: 'NEED_ROLES' });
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
      errors.push({ line, code: issue.code });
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
  const itemLine = (item: PackItem) => {
    if (pack.type === 'locations' && 'roles' in item) return `${item.text}: ${item.roles.join(', ')}`;
    return pack.type === 'questions' ? questionLine(item) : item.text;
  };

  lines.push(...uncategorized.map(itemLine));
  for (const [name, items] of groups) {
    lines.push('', `## ${name}`, ...items.map(itemLine));
  }
  return `${lines.join('\n')}\n`;
}
