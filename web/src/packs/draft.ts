// A pack while it is being edited, field by field. Pure functions: the screen is PackEditor.tsx.
// Groups are the pack's categories; every row has an id, so React and the mistakes can find it.
import {
  checkPack,
  HERO,
  parsePackText,
  parseQuestionLine,
  questionLine,
  textKey,
  type Pack,
  type PackInputDraft,
  type PackIssue,
  type PackIssueCode,
  type PackType,
} from '@party/shared';

export interface DraftRole {
  id: string;
  text: string;
}

export interface DraftItem {
  id: string;
  /** Of a question the whole line, options included: "Tea or coffee? | Tea | Coffee". */
  text: string;
  /** Kept when the type is switched to words (and back); a words pack is saved without them. */
  roles: DraftRole[];
  /** Typed into "new role" but not added yet: saving adds it. */
  pendingRole: string;
}

export interface DraftGroup {
  id: string;
  /** null: the group for items without a category, it has no name field. */
  category: string | null;
  items: DraftItem[];
  /** Typed into "new word" but not added yet: saving adds it. */
  pending: string;
}

export interface PackDraft {
  title: string;
  /** null: not chosen yet. */
  type: PackType | null;
  groups: DraftGroup[];
}

let lastId = 0;
const newId = () => `r${++lastId}`;

const tidy = (text: string) => text.trim().replace(/\s+/g, ' ');

export const newRole = (text: string): DraftRole => ({ id: newId(), text: tidy(text) });

export const newItem = (text: string, roles: readonly string[] = []): DraftItem => ({
  id: newId(),
  text: tidy(text),
  roles: roles.map(newRole),
  pendingRole: '',
});

export const newGroup = (category: string | null): DraftGroup => ({ id: newId(), category, items: [], pending: '' });

export function emptyDraft(): PackDraft {
  return { title: '', type: null, groups: [newGroup(null)] };
}

/** Adds items to the groups of their categories, making the groups that are missing. `hero`: how the player writes {hero}. */
function place(
  groups: readonly DraftGroup[],
  items: readonly { text: string; category?: string; roles?: readonly string[]; options?: readonly string[] }[],
  hero: string,
): DraftGroup[] {
  const result = [...groups];
  for (const item of items) {
    const key = textKey(item.category ?? '');
    let index = result.findIndex((g) => textKey(g.category ?? '') === key);
    if (index === -1) index = result.push(newGroup(item.category ?? null)) - 1;
    const group = result[index]!;
    result[index] = { ...group, items: [...group.items, newItem(questionLine(item).replaceAll(HERO, hero), item.roles)] };
  }
  return result;
}

export function draftFromPack(pack: Pick<Pack, 'title' | 'type' | 'items'>, hero: string = HERO): PackDraft {
  // Items without a category come first, as in the text format.
  const items = [...pack.items].sort((a, b) => Number(a.category !== undefined) - Number(b.category !== undefined));
  return { title: pack.title, type: pack.type, groups: place([], items, hero) };
}

export const allItems = (draft: PackDraft): DraftItem[] => draft.groups.flatMap((g) => g.items);

/** What must not repeat: of a question only itself, not its options. */
const itemKey = (type: PackType | null, text: string) => textKey(type === 'questions' ? parseQuestionLine(text).text : text);

export const hasItem = (draft: PackDraft, text: string): boolean =>
  allItems(draft).some((item) => itemKey(draft.type, item.text) === itemKey(draft.type, text));

export function updateGroup(draft: PackDraft, id: string, change: (group: DraftGroup) => DraftGroup): PackDraft {
  return { ...draft, groups: draft.groups.map((g) => (g.id === id ? change(g) : g)) };
}

/** Removes a category with everything in it; a pack always keeps at least one group to add to. */
export function removeGroup(draft: PackDraft, id: string): PackDraft {
  const groups = draft.groups.filter((g) => g.id !== id);
  return { ...draft, groups: groups.length > 0 ? groups : [newGroup(null)] };
}

export function updateItem(draft: PackDraft, id: string, change: (item: DraftItem) => DraftItem): PackDraft {
  return {
    ...draft,
    groups: draft.groups.map((g) =>
      g.items.some((i) => i.id === id) ? { ...g, items: g.items.map((i) => (i.id === id ? change(i) : i)) } : g,
    ),
  };
}

export function removeItem(draft: PackDraft, id: string): PackDraft {
  return { ...draft, groups: draft.groups.map((g) => ({ ...g, items: g.items.filter((i) => i.id !== id) })) };
}

/** "Врач, медсестра" typed at once is two roles: a comma can't be part of a role. Repeats are skipped. */
export function addRoles(item: DraftItem, text: string): DraftItem {
  const roles = [...item.roles];
  for (const role of text.split(',').map(newRole)) {
    if (role.text !== '' && !roles.some((r) => textKey(r.text) === textKey(role.text))) roles.push(role);
  }
  return { ...item, roles, pendingRole: '' };
}

/** Whatever is typed into the "new…" fields becomes rows: nobody should lose the last word on saving. */
export function flushPending(draft: PackDraft): PackDraft {
  return {
    ...draft,
    groups: draft.groups.map((group) => ({
      ...group,
      pending: '',
      items: [...group.items, ...(tidy(group.pending) ? [newItem(group.pending)] : [])].map((item) =>
        item.pendingRole ? addRoles(item, item.pendingRole) : item,
      ),
    })),
  };
}

/** The pack to send; an unchecked draft, the schema has the last word. */
export function draftToInput(draft: PackDraft & { type: PackType }, lang?: Pack['lang']): PackInputDraft {
  const items = draft.groups.flatMap((group) => {
    const category = tidy(group.category ?? '');
    return group.items.map((item) => ({ item, category: category ? { category } : {} }));
  });
  const common = { title: draft.title, ...(lang ? { lang } : {}) };
  if (draft.type === 'questions') {
    return { ...common, type: 'questions', items: items.map(({ item, category }) => ({ ...parseQuestionLine(item.text), ...category })) };
  }
  return draft.type === 'locations'
    ? {
        ...common,
        type: 'locations',
        items: items.map(({ item, category }) => ({ text: item.text, ...category, roles: item.roles.map((r) => r.text) })),
      }
    : { ...common, type: 'words', items: items.map(({ item, category }) => ({ text: item.text, ...category })) };
}

/** Everything the player has typed, without the ids: two equal ones mean nothing to lose. */
export function draftContent(draft: PackDraft): string {
  return JSON.stringify([
    draft.title,
    draft.type,
    draft.groups.map((g) => [
      g.category,
      g.pending,
      g.items.map((i) => [i.text, i.pendingRole, i.roles.map((r) => r.text)]),
    ]),
  ]);
}

/** What is wrong with a field; texts/ says it in words. */
export type PackProblem = PackIssueCode | 'NO_TITLE' | 'NO_TYPE' | 'REPEATED' | 'TITLE_TOO_LONG' | 'QUESTION_TOO_LONG';

/** Which field is wrong → what to say next to it. Keys: title, type, items, or `<kind>:<row id>`. */
export type Problems = ReadonlyMap<string, PackProblem>;

/** The schema's problems (paths like "items.3.roles.0") at the fields of the form. */
export function locateIssues(draft: PackDraft, issues: readonly PackIssue[]): Problems {
  const rows = draft.groups.flatMap((group) => group.items.map((item) => ({ group, item })));
  const problems = new Map<string, PackProblem>();
  for (const { path, code } of issues) {
    const [field, index, part, roleIndex] = path.split('.');
    const row = field === 'items' && index !== undefined ? rows[Number(index)] : undefined;
    let key = field === 'title' || field === 'type' ? field : 'items';
    if (row) {
      const role = part === 'roles' && roleIndex !== undefined ? row.item.roles[Number(roleIndex)] : undefined;
      if (role) key = `role:${role.id}`;
      else if (part === 'roles') key = `roles:${row.item.id}`;
      else if (part === 'category') key = `category:${row.group.id}`;
      else key = `item:${row.item.id}`;
    }
    const isLongQuestion = draft.type === 'questions' && code === 'TOO_LONG' && key.startsWith('item:');
    if (!problems.has(key)) problems.set(key, key === 'title' ? titleProblem(code) : isLongQuestion ? 'QUESTION_TOO_LONG' : code);
  }
  return problems;
}

/** The title has its own limit, and "empty: delete it" makes no sense for it. */
const titleProblem = (code: PackIssueCode): PackProblem =>
  code === 'EMPTY' ? 'NO_TITLE' : code === 'TOO_LONG' ? 'TITLE_TOO_LONG' : code;

/** Every mistake of the draft; none means it can be saved. */
export function checkDraft(draft: PackDraft): Problems {
  const { type } = draft;
  if (type === null) {
    const problems = new Map<string, PackProblem>([['type', 'NO_TYPE']]);
    if (tidy(draft.title) === '') problems.set('title', 'NO_TITLE');
    return problems;
  }
  const checked = checkPack(draftToInput({ ...draft, type }));
  const problems = new Map<string, PackProblem>(checked.ok ? [] : locateIssues(draft, checked.issues));

  // The schema only says that something repeats; show which rows.
  const markRepeats = (rows: readonly { id: string; text: string }[], kind: string) => {
    const seen = new Set<string>();
    for (const { id, text } of rows) {
      const key = textKey(text);
      if (key !== '' && seen.has(key) && !problems.has(`${kind}:${id}`)) problems.set(`${kind}:${id}`, 'REPEATED');
      seen.add(key);
    }
  };
  markRepeats(type === 'questions' ? allItems(draft).map(({ id, text }) => ({ id, text: parseQuestionLine(text).text })) : allItems(draft), 'item');
  if (type === 'locations') for (const item of allItems(draft)) markRepeats(item.roles, 'role');
  return problems;
}

/** Does this location have a mistake anywhere inside? (It may be folded.) */
export function itemHasProblem(item: DraftItem, problems: Problems): boolean {
  return (
    problems.has(`item:${item.id}`) ||
    problems.has(`roles:${item.id}`) ||
    item.roles.some((role) => problems.has(`role:${role.id}`))
  );
}

/**
 * Adds a pasted list (the text format of packText.ts, "##" and roles included). What is wrong in it
 * is not refused: it lands in the form, where the mistakes are shown at their fields.
 */
export function addList(draft: PackDraft, text: string, hero: string = HERO): { draft: PackDraft; added: number; skipped: number } {
  const parsed = parsePackText(text, { type: draft.type ?? undefined });
  const typed = { ...draft, type: parsed.type };
  const fresh = parsed.items.filter((item) => !hasItem(typed, item.text));
  // Repeats inside the text itself are in `notes` (so are repeated roles, those don't count).
  const repeats = parsed.notes.filter((note) => note.code === 'REPEATED_ITEM').length;
  return {
    draft: {
      title: tidy(draft.title) === '' ? (parsed.title ?? '') : draft.title,
      type: fresh.length > 0 ? parsed.type : draft.type,
      groups: place(draft.groups, fresh, hero),
    },
    added: fresh.length,
    skipped: parsed.items.length - fresh.length + repeats,
  };
}
