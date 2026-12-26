import { describe, expect, it } from 'vitest';
import type { Pack } from '@party/shared';
import { spyCatalog, toLocationSetInfo, toWordSetInfo } from './content.js';
import { testCatalog } from './catalog.fixture.js';

const pack = (id: string, type: 'locations' | 'words', title: string): Pack =>
  ({
    id,
    type,
    title,
    lang: 'ru',
    items:
      type === 'locations'
        ? [{ text: 'Парк', roles: ['Сторож', 'Турист'], category: 'Город' }]
        : [{ text: 'Кот', category: 'Домашние' }, { text: 'Жираф' }],
    builtIn: true,
    createdAt: null,
    updatedAt: null,
  }) as Pack;

/** The same texts in every language. */
const same = (p: Pack) => ({ ru: p, uk: p, en: p });

describe('spyCatalog', () => {
  it('turns location packs into location sets and word packs into word sets, in order', () => {
    const catalog = spyCatalog([
      same(pack('city', 'locations', 'Город')),
      same(pack('animals', 'words', 'Звери')),
      same(pack('work', 'locations', 'Работа')),
    ]);
    expect(catalog).toEqual({
      sets: [
        { id: 'city', name: 'Город', locations: [{ name: 'Парк', roles: ['Сторож', 'Турист'], category: 'Город' }] },
        { id: 'work', name: 'Работа', locations: [{ name: 'Парк', roles: ['Сторож', 'Турист'], category: 'Город' }] },
      ],
      wordSets: [
        {
          id: 'animals',
          name: 'Звери',
          // The category is the word's own "## category", or else the pack's title.
          words: [
            { text: 'Кот', category: 'Домашние' },
            { text: 'Жираф', category: 'Звери' },
          ],
        },
      ],
    });
  });

  it('refuses to start the Spy without a single location pack', () => {
    expect(() => spyCatalog([same(pack('animals', 'words', 'Звери'))])).toThrow(/No location packs/);
  });
});

describe('what clients learn about the sets', () => {
  it('is names and sizes: no roles, no words', () => {
    expect(toLocationSetInfo(testCatalog.sets, 'en')).toEqual([
      { id: 'alpha', name: 'Альфа', locationCount: 2 },
      { id: 'beta', name: 'Бета', locationCount: 1 },
      { id: 'gamma', name: 'Гамма', locationCount: 1 },
    ]);
    expect(toWordSetInfo(testCatalog.wordSets, 'en')).toEqual([
      { id: 'fruit', name: 'Фрукты', wordCount: 3 },
      { id: 'tools', name: 'Инструменты', wordCount: 1 },
    ]);
  });
});
