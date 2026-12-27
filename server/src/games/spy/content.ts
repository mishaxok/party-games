// What the "Spy" plays with, made from packs (server/src/packs): location packs become location
// sets, word packs become word sets.
// The built-in ones are translated (LocalText), players' own packs stay as they are written.
import type { LocationSetInfo, Pack, PackGroup, PackLang, SpyMode, WordSetInfo } from '@party/shared';
import { canonical, localText, textIn, type LocalText, type Translated } from '../../localText.js';

export interface Location {
  name: LocalText;
  roles: LocalText[];
  /** The location's `## category` in its pack, or the pack's title (the spy's hint on easy). */
  category: LocalText;
}

/** Only built-in sets have these; players' own packs are listed apart and chosen when added. */
interface BuiltinTraits {
  group?: PackGroup;
  offByDefault?: boolean;
}

export interface LocationSet extends BuiltinTraits {
  id: string;
  name: LocalText;
  locations: Location[];
}

export interface Word {
  text: LocalText;
  /** The word's `## category` in its pack, or the pack's title (the spy's hint on easy and normal). */
  category: LocalText;
}

export interface WordSet extends BuiltinTraits {
  id: string;
  name: LocalText;
  words: Word[];
}

export interface SpyCatalog {
  sets: LocationSet[];
  wordSets: WordSet[];
}

type LocationPack = Extract<Pack, { type: 'locations' }>;
type WordPack = Extract<Pack, { type: 'words' }>;

export function toLocationSet(pack: LocationPack): LocationSet {
  return {
    id: pack.id,
    name: pack.title,
    locations: pack.items.map((item) => ({
      name: item.text,
      roles: [...item.roles],
      category: item.category ?? pack.title,
    })),
  };
}

export function toWordSet(pack: WordPack): WordSet {
  return {
    id: pack.id,
    name: pack.title,
    words: pack.items.map((item) => ({ text: item.text, category: item.category ?? pack.title })),
  };
}

/** Names that are only typed, for each item (BuiltinPack.also). */
type OtherNames = readonly (readonly string[])[] | undefined;

/** A built-in pack: the same set in every language, put together text by text. */
function translatedLocationSet({ ru, uk, en }: Translated<LocationSet>, also: OtherNames): LocationSet {
  return {
    id: ru.id,
    name: merge(ru.name, uk.name, en.name),
    locations: ru.locations.map((location, i) => {
      const [inUk, inEn] = [uk.locations[i]!, en.locations[i]!];
      return {
        name: merge(location.name, inUk.name, inEn.name, also?.[i]),
        roles: location.roles.map((role, r) => merge(role, inUk.roles[r]!, inEn.roles[r]!)),
        category: merge(location.category, inUk.category, inEn.category),
      };
    }),
  };
}

function translatedWordSet({ ru, uk, en }: Translated<WordSet>, also: OtherNames): WordSet {
  return {
    id: ru.id,
    name: merge(ru.name, uk.name, en.name),
    words: ru.words.map((word, i) => ({
      text: merge(word.text, uk.words[i]!.text, en.words[i]!.text, also?.[i]),
      category: merge(word.category, uk.words[i]!.category, en.words[i]!.category),
    })),
  };
}

function merge(ru: LocalText, uk: LocalText, en: LocalText, also?: readonly string[]): LocalText {
  return localText({ ru: textIn(ru, 'ru'), uk: textIn(uk, 'uk'), en: textIn(en, 'en') }, also);
}

/** Every built-in pack becomes a set of its kind. The Spy needs at least one location set. */
export function spyCatalog(packs: readonly (Translated<Pack> & BuiltinTraits & { also?: OtherNames })[]): SpyCatalog {
  const catalog: SpyCatalog = { sets: [], wordSets: [] };
  for (const { ru, uk, en, group, offByDefault, also } of packs) {
    if (ru.type === 'locations' && uk.type === 'locations' && en.type === 'locations') {
      const set = translatedLocationSet({ ru: toLocationSet(ru), uk: toLocationSet(uk), en: toLocationSet(en) }, also);
      catalog.sets.push({ ...set, group, offByDefault });
    } else if (ru.type === 'words' && uk.type === 'words' && en.type === 'words') {
      const set = translatedWordSet({ ru: toWordSet(ru), uk: toWordSet(uk), en: toWordSet(en) }, also);
      catalog.wordSets.push({ ...set, group, offByDefault });
    }
  }
  if (catalog.sets.length === 0) throw new Error('No location packs: the Spy has nothing to play');
  return catalog;
}

/** What clients may know about the sets: names (in the player's language) and sizes, no roles. */
export function toLocationSetInfo(sets: readonly LocationSet[], lang: PackLang): LocationSetInfo[] {
  return sets.map((set) => ({ id: set.id, name: textIn(set.name, lang), locationCount: set.locations.length, group: set.group }));
}

/** What clients may know about word sets: names and sizes, no words. */
export function toWordSetInfo(sets: readonly WordSet[], lang: PackLang): WordSetInfo[] {
  return sets.map((set) => ({ id: set.id, name: textIn(set.name, lang), wordCount: set.words.length, group: set.group }));
}

/** Turns an item as the statistics keep it (canonical) into the reader's language. */
export type ItemTranslator = (mode: SpyMode, item: string, lang: PackLang) => string;

/** Knows the built-in items; anything else (players' own packs) stays as it is. */
export function itemTranslator(catalog: SpyCatalog): ItemTranslator {
  const byName = (texts: LocalText[]) => new Map(texts.map((text) => [canonical(text), text]));
  const items: Record<SpyMode, Map<string, LocalText>> = {
    locations: byName(catalog.sets.flatMap((set) => set.locations.map((l) => l.name))),
    words: byName(catalog.wordSets.flatMap((set) => set.words.map((w) => w.text))),
  };
  return (mode, item, lang) => textIn(items[mode].get(item) ?? item, lang);
}
