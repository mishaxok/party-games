import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { PACK_LANGS, packToText, parsePackText, textKey } from '@party/shared';
import { loadBuiltinPacks } from './builtin.js';

const CONTENT_PACKS = fileURLToPath(new URL('../../../content/packs', import.meta.url));

describe('content/packs (the built-in packs)', () => {
  const builtins = loadBuiltinPacks(CONTENT_PACKS);
  const packs = builtins.map((pack) => pack.ru);
  const everyLanguage = builtins.flatMap((pack) => PACK_LANGS.map((lang) => ({ ...pack[lang], lang })));

  it('are 8 location packs of 10 and 18 word packs of 25, in file name order, read-only', () => {
    const ids = (type: string) => packs.filter((p) => p.type === type).map((p) => p.id);
    expect(ids('locations')).toEqual(['city', 'fantasy', 'leisure', 'sport', 'study', 'travel', 'unusual', 'work']);
    expect(ids('words')).toEqual([
      'animals', 'brands', 'brawl-stars', 'cities', 'clash-royale', 'counter-strike', 'countries', 'dota-2', 'food',
      'jobs', 'minecraft', 'movies', 'music', 'sports', 'superheroes', 'things', 'transport', 'video-games',
    ]);
    for (const pack of packs) expect(pack.items.length, pack.id).toBe(pack.type === 'locations' ? 10 : 25);
    expect(packs.every((p) => p.builtIn && p.createdAt === null)).toBe(true);
  });

  // The spy's list of 40 locations fits on a phone; the host adds more on purpose.
  // A pack about one game is only for those who play it.
  it('give a new room 40 locations and the words everyone knows', () => {
    const on = builtins.filter((p) => !p.offByDefault).map((p) => p.ru);
    expect(on.filter((p) => p.type === 'locations').map((p) => p.id)).toEqual(['city', 'leisure', 'unusual', 'work']);
    const offWords = builtins.filter((p) => p.offByDefault && p.ru.type === 'words').map((p) => p.ru.id);
    expect(offWords).toEqual(['brawl-stars', 'clash-royale', 'counter-strike', 'dota-2', 'minecraft']);
  });

  it('have every title, location, role and word in all three languages', () => {
    for (const { ru, uk, en } of builtins) {
      expect([uk.lang, uk.items.length, en.lang, en.items.length]).toEqual(['uk', ru.items.length, 'en', ru.items.length]);
      // Text of another language left in by mistake: its own letters give it away.
      const texts = (pack: typeof ru) => JSON.stringify([pack.title, pack.items]);
      expect(texts(ru), ru.id).not.toMatch(/[іїєґІЇЄҐ]/);
      expect(texts(uk), ru.id).not.toMatch(/[ыэъёЫЭЪЁ]/);
      expect(texts(en), ru.id).not.toMatch(/\p{Script=Cyrillic}/u);
    }
  });

  // Our own rule for the built-in Spy locations (players' packs may have 1–10 roles).
  it('give every location 7 different roles', () => {
    for (const pack of everyLanguage) {
      if (pack.type !== 'locations') continue;
      for (const item of pack.items) {
        expect(new Set(item.roles).size, `${pack.id} / ${item.text}`).toBe(7);
      }
    }
  });

  it('survive export to text and import back unchanged', () => {
    for (const { id, builtIn: _b, createdAt: _c, updatedAt: _u, ...pack } of everyLanguage) {
      const parsed = parsePackText(packToText(pack), { lang: pack.lang });
      expect(parsed.errors, id).toEqual([]);
      expect(parsed.pack, id).toEqual(pack);
    }
  });

  // A word that is also a location, or is in two packs, would make the spy's category a lie.
  it('have unique locations and words across all packs', () => {
    for (const lang of PACK_LANGS) {
      const names = builtins.flatMap((p) => p[lang].items.map((i) => textKey(i.text)));
      expect(names.filter((name, i) => names.indexOf(name) !== i), lang).toEqual([]);
    }
  });

  it('have other names to type that no other item of the pack has', () => {
    for (const pack of builtins) {
      expect(pack.also, pack.ru.id).toHaveLength(pack.ru.items.length);
      const owners = new Map<string, number>();
      pack.ru.items.forEach((_, i) => {
        for (const name of [...PACK_LANGS.map((lang) => pack[lang].items[i]!.text), ...pack.also[i]!]) {
          expect(owners.get(textKey(name)) ?? i, `${pack.ru.id}: ${name}`).toBe(i);
          owners.set(textKey(name), i);
        }
      });
    }
  });
});

describe('loadBuiltinPacks', () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  function folderWith(files: Record<string, string>): string {
    dir = mkdtempSync(join(tmpdir(), 'party-packs-'));
    for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
    return dir;
  }
  const all = <T>(value: T) => ({ ru: value, uk: value, en: value });
  const words = (title: string) =>
    JSON.stringify({ type: 'words', group: 'world', title: all(title), items: ['а', 'б', 'в', 'г', 'д'].map((t) => ({ text: all(t) })) });

  it('takes the id from the file name and ignores other files', () => {
    const packs = loadBuiltinPacks(folderWith({ 'b.json': words('Б'), 'a.json': words('А'), 'README.md': '#' }));
    expect(packs.map(({ ru }) => [ru.id, ru.title, ru.lang])).toEqual([
      ['a', 'А', 'ru'],
      ['b', 'Б', 'ru'],
    ]);
  });

  it('stops the server on a broken file, naming the file and the problem', () => {
    expect(() => loadBuiltinPacks(folderWith({ 'bad.json': '{' }))).toThrow(/bad\.json: not valid JSON/);
    expect(() => loadBuiltinPacks(folderWith({ 'short.json': words('x'.repeat(51)) }))).toThrow(
      /short\.json: ru: title: TOO_LONG/,
    );
    expect(() => loadBuiltinPacks(folderWith({ 'Big Name.json': words('А') }))).toThrow(/file name/);
    const badAlso = words('А').replace('{"text"', '{"also":"x","text"');
    expect(() => loadBuiltinPacks(folderWith({ 'a.json': badAlso }))).toThrow(/items\.0\.also: must be a list/);
    const noGroup = words('А').replace('world', 'moon');
    expect(() => loadBuiltinPacks(folderWith({ 'a.json': noGroup }))).toThrow(/a\.json: group: must be one of/);
    expect(() => loadBuiltinPacks(folderWith({}))).toThrow(/No built-in packs/);
  });

  it('stops the server on a missing translation or a different number of roles', () => {
    const items = ['а', 'б', 'в', 'г', 'д'].map((t) => ({ text: all(t), roles: all(['1', '2']) }));
    const pack = { type: 'locations', group: 'world', title: all('А'), items };
    const withFirst = (first: object) => JSON.stringify({ ...pack, items: [first, ...items.slice(1)] });
    expect(() => loadBuiltinPacks(folderWith({ 'ok.json': JSON.stringify(pack) }))).not.toThrow();
    expect(() =>
      loadBuiltinPacks(folderWith({ 'a.json': withFirst({ ...items[0], text: { ru: 'а', en: 'a' } }) })),
    ).toThrow(/a\.json: uk: items\.0\.text: WRONG_SHAPE/);
    expect(() =>
      loadBuiltinPacks(folderWith({ 'a.json': withFirst({ ...items[0], roles: { ...all(['1', '2']), en: ['1'] } }) })),
    ).toThrow(/items\.0 \(а\): a different number of roles/);
  });
});
