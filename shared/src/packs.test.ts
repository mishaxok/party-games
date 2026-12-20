import { describe, expect, it } from 'vitest';
import { PACK_LIMITS } from './packLimits.js';
import { checkPack, textKey } from './packs.js';

const text = (length: number, letter = 'я') => letter.repeat(length);

/** A valid locations pack with `count` items; change what the test is about. */
function locations(count = 5) {
  return {
    type: 'locations',
    title: 'Мои локации',
    lang: 'ru',
    items: Array.from({ length: count }, (_, i) => ({ text: `Место ${i + 1}`, roles: ['Гость', 'Хозяин'] })),
  };
}
function words(count = 5) {
  return {
    type: 'words',
    title: 'Мои слова',
    items: Array.from({ length: count }, (_, i) => ({ text: `Слово ${i + 1}` })),
  };
}

/** The messages of a failed check (fails the test if the pack passed). */
function problems(input: unknown): string[] {
  const result = checkPack(input);
  if (result.ok) throw new Error('expected the pack to be rejected');
  return result.issues.map((i) => `${i.path}: ${i.message}`);
}
const passes = (input: unknown) => checkPack(input).ok;

describe('pack schema', () => {
  it('accepts a locations pack and a words pack', () => {
    expect(passes(locations())).toBe(true);
    expect(passes(words())).toBe(true);
  });

  it('cleans up: trims texts and fills in the language', () => {
    const result = checkPack({
      ...words(),
      title: '  Мои слова  ',
      items: [{ text: ' Кот ', category: ' Звери ' }, ...words(4).items],
    });
    if (!result.ok) throw new Error(JSON.stringify(result.issues));
    expect(result.pack.title).toBe('Мои слова');
    expect(result.pack.lang).toBe('ru');
    expect(result.pack.items[0]).toEqual({ text: 'Кот', category: 'Звери' });
  });

  it('title: 1 to 50 characters', () => {
    expect(passes({ ...words(), title: text(PACK_LIMITS.titleMax) })).toBe(true);
    expect(problems({ ...words(), title: text(PACK_LIMITS.titleMax + 1) })).toEqual([
      'title: Название: не длиннее 50 символов',
    ]);
    expect(problems({ ...words(), title: '   ' })).toEqual(['title: Название: пусто']);
  });

  it('item, role and category: up to 40 characters each', () => {
    const at = (t: string, r: string, c: string) => ({
      ...locations(),
      items: [{ text: t, roles: [r], category: c }, ...locations(4).items],
    });
    expect(passes(at(text(40), text(40), text(40)))).toBe(true);
    expect(problems(at(text(41), 'Роль', 'Кат'))).toEqual(['items.0.text: Элемент: не длиннее 40 символов']);
    expect(problems(at('Место', text(41), 'Кат'))).toEqual(['items.0.roles.0: Роль: не длиннее 40 символов']);
    expect(problems(at('Место', 'Роль', text(41)))).toEqual(['items.0.category: Категория: не длиннее 40 символов']);
  });

  it('5 to 200 items', () => {
    expect(passes(locations(PACK_LIMITS.itemsMin))).toBe(true);
    expect(passes(words(PACK_LIMITS.itemsMax))).toBe(true);
    expect(problems(locations(PACK_LIMITS.itemsMin - 1))).toEqual(['items: Элементов — хотя бы 5']);
    expect(problems(words(PACK_LIMITS.itemsMax + 1))).toEqual(['items: Элементов — не больше 200']);
  });

  it('a location has 1 to 10 roles', () => {
    const withRoles = (n: number) => {
      const pack = locations();
      pack.items[0]!.roles = Array.from({ length: n }, (_, i) => `Роль ${i + 1}`);
      return pack;
    };
    expect(passes(withRoles(1))).toBe(true);
    expect(passes(withRoles(10))).toBe(true);
    expect(problems(withRoles(0))).toEqual(['items.0.roles: Нужна хотя бы 1 роль']);
    expect(problems(withRoles(11))).toEqual(['items.0.roles: Ролей — не больше 10']);
  });

  it('a word has no roles, a location must have them', () => {
    const word = words();
    (word.items[0] as Record<string, unknown>).roles = ['Роль'];
    expect(problems(word)).toEqual(['items.0: У слов нет ролей (роли бывают только в паке локаций)']);
    const place = locations() as { items: Record<string, unknown>[] };
    delete place.items[0]!.roles;
    expect(problems(place)).toEqual(['items.0.roles: У локации нужны роли: «Место: роль, роль»']);
  });

  it('no repeats: items, and roles inside a location (case, spaces and ё don\'t count)', () => {
    expect(problems({ ...words(), items: [{ text: 'Ёлка' }, { text: 'елка' }, ...words(3).items] })).toEqual([
      'items: Элементы не должны повторяться',
    ]);
    const pack = locations();
    pack.items[0]!.roles = ['Повар', 'повар '];
    expect(problems(pack)).toEqual(['items.0.roles: Роли не должны повторяться']);
  });

  it('nothing that would break the text format', () => {
    const item = (patch: object) => ({ ...locations(), items: [{ text: 'Место', roles: ['Гость'], ...patch }, ...locations(4).items] });
    expect(problems(item({ text: 'Пляж: море' }))).toEqual(['items.0.text: Элемент: без двоеточия']);
    expect(problems(item({ text: '# Пляж' }))).toEqual(['items.0.text: Элемент: не может начинаться с #']);
    expect(problems(item({ roles: ['Кок, повар'] }))).toEqual(['items.0.roles.0: Роль: без запятой']);
    expect(problems(item({ category: 'Отдых: море' }))).toEqual(['items.0.category: Категория: без двоеточия']);
    expect(problems(item({ text: 'Пляж\nморе' }))).toEqual(['items.0.text: Элемент: без переносов строк']);
  });

  it('rejects an unknown type, language or extra fields', () => {
    expect(problems({ ...words(), type: 'pictures' })).toEqual(['type: Тип пака: locations или words']);
    expect(problems({ ...words(), lang: 'xx' })).toEqual(['lang: Язык: ru, uk, en']);
    expect(problems({ ...words(), ownerTokenHash: 'x' })).toEqual([': Лишние поля: ownerTokenHash']);
    expect(problems(null)).toEqual([': Это не пак']);
    expect(problems('pack')).toEqual([': Это не пак']);
  });

  it('reports every problem at once', () => {
    expect(problems({ ...locations(3), title: '' })).toHaveLength(2);
  });
});

describe('textKey', () => {
  it('ignores case, extra spaces and ё/е', () => {
    expect(textKey('  Зелёная   Ёлка ')).toBe(textKey('зеленая елка'));
    expect(textKey('Пляж')).not.toBe(textKey('Пляжи'));
  });
});
