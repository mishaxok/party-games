// Location catalog of the "Spy" game, made from location packs (server/src/packs).
import type { LocationSetInfo, Pack } from '@party/shared';

export interface Location {
  name: string;
  roles: string[];
}

export interface LocationSet {
  id: string;
  name: string;
  locations: Location[];
}

export interface LocationCatalog {
  sets: LocationSet[];
}

/** Every locations pack becomes a set of the catalog (word packs are for other modes and games). */
export function locationCatalog(packs: readonly Pack[]): LocationCatalog {
  const sets: LocationSet[] = [];
  for (const pack of packs) {
    if (pack.type !== 'locations') continue;
    sets.push({
      id: pack.id,
      name: pack.title,
      locations: pack.items.map((item) => ({ name: item.text, roles: [...item.roles] })),
    });
  }
  if (sets.length === 0) throw new Error('No location packs: the Spy has nothing to play');
  return { sets };
}

/** What clients may know about the sets: names and sizes, no roles. */
export function toLocationSetInfo(catalog: LocationCatalog): LocationSetInfo[] {
  return catalog.sets.map((set) => ({
    id: set.id,
    name: set.name,
    locationCount: set.locations.length,
  }));
}
