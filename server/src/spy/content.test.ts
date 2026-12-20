import { describe, expect, it } from 'vitest';
import type { Pack } from '@party/shared';
import { locationCatalog, toLocationSetInfo } from './content.js';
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
        : [{ text: 'Кот' }],
    builtIn: true,
    createdAt: null,
    updatedAt: null,
  }) as Pack;

describe('locationCatalog', () => {
  it('turns every locations pack into a set, in order, and skips word packs', () => {
    const catalog = locationCatalog([
      pack('city', 'locations', 'Город'),
      pack('animals', 'words', 'Звери'),
      pack('work', 'locations', 'Работа'),
    ]);
    expect(catalog).toEqual({
      sets: [
        { id: 'city', name: 'Город', locations: [{ name: 'Парк', roles: ['Сторож', 'Турист'] }] },
        { id: 'work', name: 'Работа', locations: [{ name: 'Парк', roles: ['Сторож', 'Турист'] }] },
      ],
    });
  });

  it('refuses to start the Spy without a single location pack', () => {
    expect(() => locationCatalog([pack('animals', 'words', 'Звери')])).toThrow(/No location packs/);
  });
});

describe('toLocationSetInfo', () => {
  it('exposes names and sizes but no roles', () => {
    expect(toLocationSetInfo(testCatalog)).toEqual([
      { id: 'alpha', name: 'Альфа', locationCount: 2 },
      { id: 'beta', name: 'Бета', locationCount: 1 },
      { id: 'gamma', name: 'Гамма', locationCount: 1 },
    ]);
  });
});
