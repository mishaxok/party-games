import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { packToText, parsePackText } from '@party/shared';
import { loadBuiltinPacks } from './builtin.js';

const CONTENT_PACKS = fileURLToPath(new URL('../../../content/packs', import.meta.url));

describe('content/packs (the built-in packs)', () => {
  const packs = loadBuiltinPacks(CONTENT_PACKS);

  it('are the four location sets of the Spy, in file name order, read-only', () => {
    expect(packs.map((p) => [p.id, p.title, p.type, p.items.length])).toEqual([
      ['city', 'Город', 'locations', 10],
      ['leisure', 'Отдых', 'locations', 10],
      ['unusual', 'Необычное', 'locations', 10],
      ['work', 'Работа', 'locations', 10],
    ]);
    expect(packs.every((p) => p.builtIn && p.createdAt === null)).toBe(true);
  });

  // Our own rule for the built-in Spy locations (players' packs may have 1–10 roles).
  it('give every location 7 different roles', () => {
    for (const pack of packs) {
      if (pack.type !== 'locations') continue;
      for (const item of pack.items) {
        expect(new Set(item.roles).size, `${pack.id} / ${item.text}`).toBe(7);
      }
    }
  });

  it('survive export to text and import back unchanged', () => {
    for (const { id, builtIn: _b, createdAt: _c, updatedAt: _u, ...pack } of packs) {
      const parsed = parsePackText(packToText(pack));
      expect(parsed.errors, id).toEqual([]);
      expect(parsed.pack, id).toEqual(pack);
    }
  });

  it('have unique location names across all packs', () => {
    const names = packs.flatMap((p) => p.items.map((i) => i.text));
    expect(new Set(names).size).toBe(names.length);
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
  const words = (title: string) =>
    JSON.stringify({ type: 'words', title, items: ['а', 'б', 'в', 'г', 'д'].map((text) => ({ text })) });

  it('takes the id from the file name and ignores other files', () => {
    const packs = loadBuiltinPacks(folderWith({ 'b.json': words('Б'), 'a.json': words('А'), 'README.md': '#' }));
    expect(packs.map((p) => [p.id, p.title, p.lang])).toEqual([
      ['a', 'А', 'ru'],
      ['b', 'Б', 'ru'],
    ]);
  });

  it('stops the server on a broken file, naming the file and the problem', () => {
    expect(() => loadBuiltinPacks(folderWith({ 'bad.json': '{' }))).toThrow(/bad\.json: not valid JSON/);
    expect(() => loadBuiltinPacks(folderWith({ 'short.json': words('x'.repeat(51)) }))).toThrow(
      /short\.json: title: Название: не длиннее 50 символов/,
    );
    expect(() => loadBuiltinPacks(folderWith({ 'Big Name.json': words('А') }))).toThrow(/file name/);
    expect(() => loadBuiltinPacks(folderWith({}))).toThrow(/No built-in packs/);
  });
});
