// What the "Spy" plays with, made from packs (server/src/packs): location packs become location
// sets, word packs become word sets.
import type { LocationSetInfo, Pack, WordSetInfo } from '@party/shared';

export interface Location {
  name: string;
  roles: string[];
  /** The location's `## category` in its pack, or the pack's title (the spy's hint on easy). */
  category: string;
}

export interface LocationSet {
  id: string;
  name: string;
  locations: Location[];
}

export interface Word {
  text: string;
  /** The word's `## category` in its pack, or the pack's title (the spy's hint on easy and normal). */
  category: string;
}

export interface WordSet {
  id: string;
  name: string;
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

/** Every pack becomes a set of its kind. The Spy needs at least one location set. */
export function spyCatalog(packs: readonly Pack[]): SpyCatalog {
  const catalog: SpyCatalog = { sets: [], wordSets: [] };
  for (const pack of packs) {
    if (pack.type === 'locations') catalog.sets.push(toLocationSet(pack));
    else catalog.wordSets.push(toWordSet(pack));
  }
  if (catalog.sets.length === 0) throw new Error('No location packs: the Spy has nothing to play');
  return catalog;
}

/** What clients may know about the sets: names and sizes, no roles. */
export function toLocationSetInfo(sets: readonly LocationSet[]): LocationSetInfo[] {
  return sets.map((set) => ({ id: set.id, name: set.name, locationCount: set.locations.length }));
}

/** What clients may know about word sets: names and sizes, no words. */
export function toWordSetInfo(sets: readonly WordSet[]): WordSetInfo[] {
  return sets.map((set) => ({ id: set.id, name: set.name, wordCount: set.words.length }));
}
