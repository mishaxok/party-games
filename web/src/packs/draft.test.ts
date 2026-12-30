import { describe, expect, it } from 'vitest';
import { checkPack, type PackInput } from '@party/shared';
import {
  addList,
  addRoles,
  allItems,
  checkDraft,
  draftContent,
  draftFromPack,
  draftToInput,
  emptyDraft,
  flushPending,
  locateIssues,
  newItem,
  removeGroup,
  removeItem,
  updateGroup,
  updateItem,
  type PackDraft,
} from './draft';

const LOCATIONS: PackInput = {
  type: 'locations',
  title: 'Вечеринка',
  lang: 'uk',
  items: [
    { text: 'Крыша', roles: ['романтик', 'кот'] },
    { text: 'Кухня', category: 'Дом', roles: ['повар', 'гость'] },
    { text: 'Балкон', category: 'Дом', roles: ['курильщик'] },
    { text: 'Двор', category: 'Улица', roles: ['дворник'] },
    { text: 'Подъезд', category: 'Улица', roles: ['консьерж'] },
  ],
};

const input = (draft: PackDraft, lang?: 'uk') => draftToInput(draft as PackDraft & { type: 'words' }, lang);
const words = (...texts: string[]): PackDraft => {
  const draft = { ...emptyDraft(), title: 'Слова', type: 'words' as const };
  return updateGroup(draft, draft.groups[0]!.id, (g) => ({ ...g, items: texts.map((t) => newItem(t)) }));
};

describe('a saved pack in the form', () => {
  it('comes back unchanged, language included', () => {
    const checked = checkPack(input(draftFromPack(LOCATIONS), 'uk'));
    expect(checked).toEqual({ ok: true, pack: LOCATIONS });
  });

  it('has one group per category, items without one first', () => {
    const mixed = { ...LOCATIONS, items: [...LOCATIONS.items].reverse() } as PackInput;
    const draft = draftFromPack(mixed);
    expect(draft.groups.map((g) => [g.category, g.items.length])).toEqual([
      [null, 1],
      ['Улица', 2],
      ['Дом', 2],
    ]);
  });
});

describe('editing', () => {
  it('several roles typed with commas are several roles, repeats skipped', () => {
    const item = addRoles(newItem('Больница', ['Врач']), ' врач, медсестра,, пациент ');
    expect(item.roles.map((r) => r.text)).toEqual(['Врач', 'медсестра', 'пациент']);
  });

  it('saving adds what is typed but not added yet', () => {
    let draft = draftFromPack(LOCATIONS);
    const roof = allItems(draft)[0]!;
    draft = updateItem(draft, roof.id, (i) => ({ ...i, pendingRole: 'трубочист' }));
    draft = updateGroup(draft, draft.groups[2]!.id, (g) => ({ ...g, pending: ' Парк ' }));
    const ready = flushPending(draft);
    expect(allItems(ready)[0]!.roles.map((r) => r.text)).toEqual(['романтик', 'кот', 'трубочист']);
    expect(ready.groups[2]!.items.map((i) => i.text)).toEqual(['Двор', 'Подъезд', 'Парк']);
    expect(ready.groups.every((g) => g.pending === '')).toBe(true);
  });

  it('switching to words and back keeps the roles; a words pack is saved without them', () => {
    const asWords = { ...draftFromPack(LOCATIONS), type: 'words' as const };
    expect(checkDraft(asWords).size).toBe(0);
    expect(input(asWords).items[0]).toEqual({ text: 'Крыша' });
    expect(checkPack(input({ ...asWords, type: 'locations' }, 'uk'))).toEqual({ ok: true, pack: LOCATIONS });
  });

  it('removes items and categories, but always leaves a group to add to', () => {
    let draft = draftFromPack(LOCATIONS);
    draft = removeItem(draft, allItems(draft)[0]!.id);
    expect(allItems(draft).map((i) => i.text)).not.toContain('Крыша');
    for (const group of draft.groups) draft = removeGroup(draft, group.id);
    expect(draft.groups).toHaveLength(1);
    expect(draft.groups[0]).toMatchObject({ category: null, items: [] });
  });

  it('knows whether there is something to lose', () => {
    const [a, b] = [draftFromPack(LOCATIONS), draftFromPack(LOCATIONS)];
    expect(draftContent(a)).toBe(draftContent(b)); // different ids, same content
    expect(draftContent(updateGroup(a, a.groups[0]!.id, (g) => ({ ...g, pending: 'П' })))).not.toBe(draftContent(b));
  });

  it('a category left without a name is no category', () => {
    const draft = words('кот');
    const unnamed = updateGroup(draft, draft.groups[0]!.id, (g) => ({ ...g, category: '  ' }));
    expect(input(unnamed).items).toEqual([{ text: 'кот' }]);
  });
});

describe('mistakes at their fields', () => {
  it('a new pack: the title and the type', () => {
    expect([...checkDraft(emptyDraft()).keys()].sort()).toEqual(['title', 'type']);
  });

  it('points at the item, the role, the missing roles and the category', () => {
    let draft = draftFromPack(LOCATIONS);
    const [roof, kitchen, balcony] = allItems(draft) as [ReturnType<typeof newItem>, ReturnType<typeof newItem>, ReturnType<typeof newItem>];
    draft = updateItem(draft, roof.id, (i) => ({ ...i, text: 'Крыша: верх' }));
    draft = updateItem(draft, kitchen.id, (i) => ({ ...i, roles: [i.roles[0]!, { ...i.roles[1]!, text: '' }] }));
    draft = updateItem(draft, balcony.id, (i) => ({ ...i, roles: [] }));
    draft = updateGroup(draft, draft.groups[2]!.id, (g) => ({ ...g, category: 'а:б' }));
    const problems = checkDraft({ ...draft, title: ' ' });
    expect(Object.fromEntries(problems)).toEqual({
      title: 'NO_TITLE',
      [`item:${roof.id}`]: 'NO_COLON',
      [`role:${kitchen.roles[1]!.id}`]: 'EMPTY',
      [`roles:${balcony.id}`]: 'NEED_ROLES',
      [`category:${draft.groups[2]!.id}`]: 'NO_COLON',
    });
  });

  it('shows which row repeats', () => {
    const draft = words('Ёлка', 'кот', 'пёс', 'дом', ' елка ');
    const problems = checkDraft(draft);
    expect(problems.get(`item:${allItems(draft)[4]!.id}`)).toBe('REPEATED');
    expect(problems.has(`item:${allItems(draft)[0]!.id}`)).toBe(false);
  });

  it('too few items is about the whole list', () => {
    expect([...checkDraft(words('кот')).keys()]).toEqual(['items']);
  });

  it("puts the server's problems there too", () => {
    const draft = words('кот', 'пёс');
    const problems = locateIssues(draft, [{ path: 'items.1.text', code: 'TOO_LONG' }]);
    expect([...problems]).toEqual([[`item:${allItems(draft)[1]!.id}`, 'TOO_LONG']]);
  });
});

describe('a pasted list', () => {
  it('fills an empty form: title, type, categories, roles', () => {
    const { draft, added } = addList(emptyDraft(), '# Дача\nБаня: банщик\n## Двор\nСарай: хозяин, кот');
    expect(added).toBe(2);
    expect(draft).toMatchObject({ title: 'Дача', type: 'locations' });
    expect(draft.groups.map((g) => [g.category, g.items.map((i) => i.text)])).toEqual([
      [null, ['Баня']],
      ['Двор', ['Сарай']],
    ]);
  });

  it('adds to what is there: keeps the title and the type, skips repeats, joins categories', () => {
    const before = draftFromPack(LOCATIONS);
    const { draft, added, skipped } = addList(before, '# Другое\n## дом\nкухня: шеф\nЧердак\nЧердак');
    expect({ added, skipped }).toEqual({ added: 1, skipped: 2 });
    expect(draft).toMatchObject({ title: 'Вечеринка', type: 'locations' });
    expect(draft.groups[1]!.items.map((i) => i.text)).toEqual(['Кухня', 'Балкон', 'Чердак']);
    // No roles were written: not lost, but shown as a mistake to fix.
    expect(checkDraft(draft).get(`roles:${draft.groups[1]!.items[2]!.id}`)).toBe('NEED_ROLES');
  });

  it('an empty text adds nothing', () => {
    expect(addList(emptyDraft(), ' \n ')).toMatchObject({ added: 0, skipped: 0, draft: { type: null } });
  });
});

describe('questions', () => {
  const QUESTIONS: PackInput = {
    type: 'questions',
    title: 'Наши',
    lang: 'ru',
    items: [
      { text: 'Кто опоздает?' },
      { text: 'Кот пишет: ___' },
      { text: 'Что {hero} ест?', options: ['Суп', 'Торт'] },
      { text: 'Кто уснёт?' },
      { text: 'Чай или кофе?', options: ['Чай', 'Кофе'] },
    ],
  };
  const of = (...lines: string[]): PackDraft => ({ ...words(...lines), type: 'questions' });

  it('are edited as lines, with the hero in the language of the player', () => {
    const draft = draftFromPack(QUESTIONS, '{герой}');
    expect(allItems(draft)[2]!.text).toBe('Что {герой} ест? | Суп | Торт');
    expect(checkPack(input(draft))).toEqual({ ok: true, pack: QUESTIONS });
  });

  it('every mistake is at its line, and a long one has a limit of its own', () => {
    const draft = of('Он ___ и ___', 'Да? | Да', `${'а'.repeat(121)}`, `Да или нет? | ${'а'.repeat(46)} | Нет`, 'Хорошо?', 'хорошо? | Да | Нет');
    const problems = checkDraft(draft);
    expect(allItems(draft).map(({ id }) => problems.get(`item:${id}`))).toEqual([
      'ONE_GAP', 'OPTIONS_COUNT', 'QUESTION_TOO_LONG', 'QUESTION_TOO_LONG', undefined, 'REPEATED',
    ]);
  });

  it('a pasted list is recognised, the same question with other options is a repeat', () => {
    const { draft, added } = addList(emptyDraft(), 'Кто опоздает?\nКот: ___\nЧай? | Да | Нет', '{герой}');
    expect([draft.type, added]).toEqual(['questions', 3]);
    expect(addList(draft, 'чай? | Нет | Да\nЧто {hero} ест? | Суп | Торт', '{герой}')).toMatchObject({ added: 1, skipped: 1 });
  });
});
