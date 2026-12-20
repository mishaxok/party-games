import { describe, expect, it } from 'vitest';
import type { PackInput } from './packs.js';
import { packToText, parsePackText } from './packText.js';

const lines = (...rows: string[]) => rows.join('\n');
const five = ['Кот', 'Пёс', 'Ёж', 'Лис', 'Сыч'];

describe('parsePackText', () => {
  it('reads the example from the spec: title, categories, locations with roles', () => {
    const result = parsePackText(
      lines(
        '# Мои локации',
        '## Транспорт',
        'Подводная лодка: капитан, кок, акустик',
        'Самолёт: пилот, стюардесса, пассажир',
        'Поезд: машинист, проводник',
        '## Отдых',
        'Пляж: спасатель, турист, продавец мороженого',
        'Кемпинг: турист',
      ),
    );
    expect(result.errors).toEqual([]);
    expect(result.type).toBe('locations');
    expect(result.pack).toEqual({
      type: 'locations',
      title: 'Мои локации',
      lang: 'ru',
      items: [
        { text: 'Подводная лодка', roles: ['капитан', 'кок', 'акустик'], category: 'Транспорт' },
        { text: 'Самолёт', roles: ['пилот', 'стюардесса', 'пассажир'], category: 'Транспорт' },
        { text: 'Поезд', roles: ['машинист', 'проводник'], category: 'Транспорт' },
        { text: 'Пляж', roles: ['спасатель', 'турист', 'продавец мороженого'], category: 'Отдых' },
        { text: 'Кемпинг', roles: ['турист'], category: 'Отдых' },
      ],
    });
  });

  it('reads a words pack: one word per line, no colon', () => {
    const result = parsePackText(lines('# Звери', ...five));
    expect(result.type).toBe('words');
    expect(result.pack?.items).toEqual(five.map((text) => ({ text })));
  });

  it('ignores empty lines and extra spaces, any line endings', () => {
    const result = parsePackText(
      ['', '   #   Мои   слова  ', '', '\tКот  ', 'Пёс', '  ', 'Ёж', 'Лис', 'Сыч', ''].join('\r\n'),
    );
    expect(result.errors).toEqual([]);
    expect(result.title).toBe('Мои слова');
    expect(result.items.map((i) => [i.line, i.text])).toEqual([
      [4, 'Кот'],
      [5, 'Пёс'],
      [7, 'Ёж'],
      [8, 'Лис'],
      [9, 'Сыч'],
    ]);
  });

  it('drops repeated items and roles, and says where', () => {
    const result = parsePackText(
      lines('# Места', 'Пляж: турист, Турист, спасатель', 'Порт: моряк', 'пляж : бармен', 'Рынок: продавец', 'Цирк: клоун', 'Музей: гид'),
    );
    expect(result.errors).toEqual([]);
    expect(result.pack?.items[0]).toEqual({ text: 'Пляж', roles: ['турист', 'спасатель'] });
    expect(result.pack?.items).toHaveLength(5);
    expect(result.notes).toEqual([
      { line: 2, message: 'Повторы ролей убраны' },
      { line: 4, message: '«пляж» уже есть в строке 2 — пропущено' },
    ]);
  });

  it('can be switched by hand: as words the roles are ignored, as locations every line needs roles', () => {
    const text = lines('# Смесь', 'Пляж: турист', 'Порт', 'Рынок', 'Цирк', 'Музей');
    expect(parsePackText(text).type).toBe('locations');

    const asWords = parsePackText(text, { type: 'words' });
    expect(asWords.errors).toEqual([]);
    expect(asWords.pack?.items.map((i) => i.text)).toEqual(['Пляж', 'Порт', 'Рынок', 'Цирк', 'Музей']);

    const asLocations = parsePackText(lines('# Звери', ...five), { type: 'locations' });
    expect(asLocations.pack).toBeNull();
    expect(asLocations.errors.map((e) => e.line)).toEqual([2, 3, 4, 5, 6]);
    expect(asLocations.errors[0]?.message).toBe('У локации нужны роли: «Место: роль, роль»');
  });

  it('points every error at its line', () => {
    const result = parsePackText(
      lines(
        '# ' + 'Н'.repeat(51),
        'Пляж: турист',
        'Порт:',
        '# Второе название',
        'Рынок: ' + 'р'.repeat(41),
        'Цирк',
        '##',
        'Музей: гид, сторож',
      ),
    );
    expect(result.pack).toBeNull();
    expect(result.errors).toEqual([
      { line: 1, message: 'Название: не длиннее 50 символов' },
      { line: 3, message: 'После двоеточия нужны роли через запятую' },
      { line: 4, message: 'Название уже есть в строке 1' },
      { line: 5, message: 'Роль: не длиннее 40 символов' },
      { line: 6, message: 'У локации нужны роли: «Место: роль, роль»' },
      { line: 7, message: 'Пустая категория: напиши её после ##' },
    ]);
    // The preview still shows what was understood.
    expect(result.items.map((i) => i.text)).toEqual(['Пляж', 'Порт', 'Рынок', 'Цирк', 'Музей']);
  });

  it('reports problems of the whole pack without a line', () => {
    expect(parsePackText(lines(...five)).errors).toEqual([
      { line: null, message: 'Нет названия: первой строкой напиши «# Название»' },
    ]);
    expect(parsePackText(lines('# Мало', 'Кот', 'Пёс')).errors).toEqual([
      { line: null, message: 'Элементов — хотя бы 5' },
    ]);
    expect(parsePackText('').errors).toHaveLength(2);
  });

  it('keeps the language it was given', () => {
    expect(parsePackText(lines('# Animals', 'Cat', 'Dog', 'Fox', 'Owl', 'Elk'), { lang: 'en' }).pack?.lang).toBe('en');
  });
});

describe('packToText', () => {
  it('writes the title, items without a category, then each category', () => {
    const pack: PackInput = {
      type: 'locations',
      title: 'Места',
      lang: 'ru',
      items: [
        { text: 'Пляж', roles: ['турист'], category: 'Отдых' },
        { text: 'Порт', roles: ['моряк', 'грузчик'] },
        { text: 'Самолёт', roles: ['пилот'], category: 'Транспорт' },
        { text: 'Кемпинг', roles: ['турист'], category: 'Отдых' },
      ],
    };
    expect(packToText(pack)).toBe(
      lines(
        '# Места',
        'Порт: моряк, грузчик',
        '',
        '## Отдых',
        'Пляж: турист',
        'Кемпинг: турист',
        '',
        '## Транспорт',
        'Самолёт: пилот',
        '',
      ),
    );
  });

  it('writes a word per line', () => {
    expect(packToText({ type: 'words', title: 'Звери', items: five.map((text) => ({ text })) })).toBe(
      lines('# Звери', ...five, ''),
    );
  });
});

describe('parse → export → parse', () => {
  // The built-in packs go through it too: server/src/packs/builtin.test.ts.
  it('gives the same pack back from messy text with categories', () => {
    const messy = lines('  # Микс ', 'Б: x', '## К1', 'А:  y ,z', '', '## К2', 'В: w', '## К1', 'Г: v', 'Д: u');
    const first = parsePackText(messy);
    expect(first.errors).toEqual([]);
    const second = parsePackText(packToText(first.pack!));
    // Same items; the export groups each category together (Г and Д join К1).
    expect(new Set(second.pack!.items.map((i) => JSON.stringify(i)))).toEqual(
      new Set(first.pack!.items.map((i) => JSON.stringify(i))),
    );
    expect(parsePackText(packToText(second.pack!)).pack).toEqual(second.pack);
  });
});
