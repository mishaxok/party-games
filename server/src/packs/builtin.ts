// Built-in packs: content/packs/<id>.json, read-only, shipped with the code, in three languages.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkPack, PACK_GROUPS, PACK_LANGS, type Pack, type PackGroup, type PackLang } from '@party/shared';
import type { Translated } from '../localText.js';

/** The same pack in every language: the items (and their roles) go in the same order. */
export type BuiltinPack = Translated<Pack> & {
  /** The heading it is listed under in a lobby. */
  group: PackGroup;
  /** Not chosen in a new room: the host switches it on. */
  offByDefault: boolean;
  /** For each item: other names the spy may type for it, such as slang. Never shown. */
  also: string[][];
};

/** A built-in pack's id is its file name: lowercase latin letters, digits and "-". */
const BUILTIN_ID = /^[a-z0-9-]+$/;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * One language of a file, as an ordinary pack. In the file every text is { ru, uk, en }, roles are
 * { ru: [...], uk: [...], en: [...] }; `also` (alsoOf) is not a part of the pack. A missing translation becomes undefined: checkPack says no.
 */
function inLanguage(data: unknown, lang: PackLang): unknown {
  const pick = (value: unknown) => (isObject(value) ? value[lang] : undefined);
  if (!isObject(data)) return data;
  const { title, items, group: _group, offByDefault: _off, ...rest } = data;
  return {
    ...rest,
    lang,
    title: pick(title),
    items: Array.isArray(items)
      ? items.map((item: unknown) =>
          isObject(item)
            ? Object.fromEntries(
                Object.entries(item).flatMap(([key, value]) => (key === 'also' ? [] : [[key, pick(value)]])),
              )
            : item,
        )
      : items,
  };
}

/** The other names of an item: the same list for every language; null if it isn't a list of texts. */
function alsoOf(item: unknown): string[] | null {
  const also = isObject(item) ? (item.also ?? []) : [];
  const isName = (name: unknown): name is string => typeof name === 'string' && name.trim() !== '';
  return Array.isArray(also) && also.every(isName) ? also : null;
}

/**
 * Reads every content/packs/*.json, in file name order, and checks each language with the same
 * schema as players' packs. Throws with the file name and the problems, so a typo or a missing
 * translation stops the server at startup instead of breaking a game later.
 */
export function loadBuiltinPacks(dir: string): BuiltinPack[] {
  const files = readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .sort();
  if (files.length === 0) throw new Error(`No built-in packs in ${dir}`);

  return files.map((file) => {
    const id = file.slice(0, -'.json'.length);
    const fail = (problem: string): never => {
      throw new Error(`Built-in pack ${join(dir, file)}: ${problem}`);
    };
    if (!BUILTIN_ID.test(id)) fail('the file name must be lowercase latin letters, digits or "-"');

    let data: unknown;
    try {
      data = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    } catch (error) {
      return fail(`not valid JSON (${(error as Error).message})`);
    }

    const load = (lang: PackLang): Pack => {
      const result = checkPack(inLanguage(data, lang));
      if (!result.ok) return fail(result.issues.map((i) => `${lang}: ${i.path || 'pack'}: ${i.code}`).join('; '));
      return { ...result.pack, id, builtIn: true, createdAt: null, updatedAt: null };
    };
    const { group: groupName, offByDefault = false } = isObject(data) ? data : {};
    const group = PACK_GROUPS.find((g) => g === groupName);
    if (!group) return fail(`group: must be one of ${PACK_GROUPS.join(', ')}`);
    if (typeof offByDefault !== 'boolean') return fail('offByDefault: must be true or false');
    const pack: BuiltinPack = { ru: load('ru'), uk: load('uk'), en: load('en'), group, offByDefault, also: [] };
    pack.also = (data as { items: unknown[] }).items.map(
      (item, i) => alsoOf(item) ?? fail(`items.${i}.also: must be a list of names`),
    );
    // A role is dealt by its place in the list, so every language needs as many.
    pack.ru.items.forEach((item, i) => {
      const counts = PACK_LANGS.map((lang) => rolesOf(pack[lang], i).length);
      if (new Set(counts).size > 1) fail(`items.${i} (${item.text}): a different number of roles in the languages`);
    });
    return pack;
  });
}

function rolesOf(pack: Pack, index: number): string[] {
  return pack.type === 'locations' ? pack.items[index]!.roles : [];
}
