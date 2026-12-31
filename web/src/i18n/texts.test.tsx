import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { en as homeEn } from '../home/texts/en';
import { ru as homeRu } from '../home/texts/ru';
import { uk as homeUk } from '../home/texts/uk';
import { en as packsEn } from '../packs/texts/en';
import { ru as packsRu } from '../packs/texts/ru';
import { uk as packsUk } from '../packs/texts/uk';
import { en as photosEn } from '../photos/texts/en';
import { ru as photosRu } from '../photos/texts/ru';
import { uk as photosUk } from '../photos/texts/uk';
import { en as statsEn } from '../stats/texts/en';
import { ru as statsRu } from '../stats/texts/ru';
import { uk as statsUk } from '../stats/texts/uk';
import { en as whoEn } from '../games/who/texts/en';
import { ru as whoRu } from '../games/who/texts/ru';
import { uk as whoUk } from '../games/who/texts/uk';
import { en } from './en';
import { detectLang } from './languages';
import { ru } from './ru';
import { uk } from './uk';

const SRC = fileURLToPath(new URL('..', import.meta.url));

/** Every text of a dictionary by its path; functions count as texts too. */
function leaves(node: object, path = ''): [string, unknown][] {
  return Object.entries(node).flatMap(([key, value]) =>
    typeof value === 'object' && value !== null ? leaves(value, `${path}${key}.`) : [[path + key, value] as [string, unknown]],
  );
}

describe.each([
  { name: 'the game', languages: [ru, uk, en] },
  { name: 'the home page', languages: [homeRu, homeUk, homeEn] },
  { name: 'my packs', languages: [packsRu, packsUk, packsEn] },
  { name: 'photos', languages: [photosRu, photosUk, photosEn] },
  { name: 'statistics', languages: [statsRu, statsUk, statsEn] },
  { name: '"Кто из нас?"', languages: [whoRu, whoUk, whoEn] },
])('texts of $name', ({ languages }) => {
  it('are the same ones in every language, none of them empty', () => {
    const [first, ...rest] = languages.map((texts: object) => leaves(texts));
    for (const texts of rest) expect(texts.map(([path]) => path).sort()).toEqual(first!.map(([path]) => path).sort());
    for (const [path, text] of languages.flatMap((texts: object) => leaves(texts))) {
      if (typeof text === 'string') expect(text.trim(), path).not.toBe('');
    }
  });
});

const withoutComments = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');
const read = (file: string) => withoutComments(readFileSync(join(SRC, file), 'utf8'));

it('English has no Cyrillic, Ukrainian has no letters it does not use', () => {
  for (const file of ['i18n/en.tsx', 'home/texts/en.ts', 'packs/texts/en.ts', 'photos/texts/en.ts', 'stats/texts/en.ts', 'games/who/texts/en.ts']) expect(read(file), file).not.toMatch(/\p{Script=Cyrillic}/u);
  for (const file of ['i18n/uk.tsx', 'home/texts/uk.ts', 'packs/texts/uk.ts', 'photos/texts/uk.ts', 'stats/texts/uk.ts', 'games/who/texts/uk.ts']) expect(read(file), file).not.toMatch(/[ыэъё]/i);
});

it('no text is left in the screens: they all come from the dictionaries', () => {
  const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter(
    (file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && !/^i18n\/|\/texts\//.test(file),
  );
  expect(files.length).toBeGreaterThan(20);
  for (const file of files) expect(read(file), file).not.toMatch(/\p{Script=Cyrillic}/u);
});

it("takes the first of the phone's languages that the site has, or Russian", () => {
  expect(detectLang(['uk-UA', 'ru'])).toBe('uk');
  expect(detectLang(['de-DE', 'en-US'])).toBe('en');
  expect(detectLang(['EN'])).toBe('en');
  expect(detectLang(['de', 'fr'])).toBe('ru');
  expect(detectLang([])).toBe('ru');
  expect(detectLang([undefined])).toBe('ru');
});
