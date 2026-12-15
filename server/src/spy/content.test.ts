import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadLocationCatalog, parseLocationCatalog, toLocationSetInfo } from './content.js';
import { testCatalog } from './catalog.fixture.js';

const REAL_CATALOG = fileURLToPath(
  new URL('../../../content/spy/locations.ru.json', import.meta.url),
);

describe('content/spy/locations.ru.json', () => {
  const catalog = loadLocationCatalog(REAL_CATALOG);

  it('is a valid catalog', () => {
    expect(catalog.sets.length).toBeGreaterThan(0);
  });

  it('has at least 40 locations', () => {
    const count = catalog.sets.reduce((sum, set) => sum + set.locations.length, 0);
    expect(count).toBeGreaterThanOrEqual(40);
  });

  it('gives every location 7 different roles', () => {
    for (const set of catalog.sets) {
      for (const location of set.locations) {
        expect(new Set(location.roles).size, `${set.id} / ${location.name}`).toBe(7);
      }
    }
  });

  it('gives every location 7 roles', () => {
    for (const set of catalog.sets) {
      for (const location of set.locations) {
        expect(location.roles, `${set.id} / ${location.name}`).toHaveLength(7);
      }
    }
  });

  it('has unique location names across all sets', () => {
    const names = catalog.sets.flatMap((set) => set.locations.map((l) => l.name));
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('parseLocationCatalog', () => {
  it('accepts a valid catalog', () => {
    expect(parseLocationCatalog(structuredClone(testCatalog))).toEqual(testCatalog);
  });

  it.each([
    ['not an object', 42],
    ['no sets', { sets: [] }],
    ['bad set id', { sets: [{ id: 'Big Id', name: 'X', locations: [{ name: 'L', roles: ['r'] }] }] }],
    ['empty locations', { sets: [{ id: 'x', name: 'X', locations: [] }] }],
    ['no roles', { sets: [{ id: 'x', name: 'X', locations: [{ name: 'L', roles: [] }] }] }],
    ['blank role', { sets: [{ id: 'x', name: 'X', locations: [{ name: 'L', roles: [' '] }] }] }],
    [
      'duplicate set id',
      {
        sets: [
          { id: 'x', name: 'X', locations: [{ name: 'L', roles: ['r'] }] },
          { id: 'x', name: 'Y', locations: [{ name: 'M', roles: ['r'] }] },
        ],
      },
    ],
  ])('rejects %s', (_, data) => {
    expect(() => parseLocationCatalog(data)).toThrow(/Invalid location catalog/);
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
