// Location catalog of the "Spy" game: loaded from content/spy/locations.ru.json.
import { readFileSync } from 'node:fs';
import type { LocationSetInfo } from '@party/shared';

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

/**
 * Checks that untrusted JSON really is a catalog. Throws with a readable
 * message, so a typo in the content file stops the server at startup
 * instead of breaking a game later.
 */
export function parseLocationCatalog(data: unknown): LocationCatalog {
  const fail = (where: string, problem: string): never => {
    throw new Error(`Invalid location catalog at ${where}: ${problem}`);
  };

  if (!isRecord(data) || !Array.isArray(data.sets) || data.sets.length === 0) {
    return fail('root', 'expected { "sets": [ ... ] } with at least one set');
  }

  const setIds = new Set<string>();
  const sets = data.sets.map((set: unknown, i): LocationSet => {
    const where = `sets[${i}]`;
    if (!isRecord(set)) return fail(where, 'expected an object');
    if (typeof set.id !== 'string' || !/^[a-z0-9-]+$/.test(set.id)) {
      return fail(where, 'id must be lowercase latin letters, digits or "-"');
    }
    if (setIds.has(set.id)) return fail(where, `duplicate id "${set.id}"`);
    setIds.add(set.id);
    if (!isNonEmptyString(set.name)) return fail(where, 'name must be a non-empty string');
    if (!Array.isArray(set.locations) || set.locations.length === 0) {
      return fail(where, 'locations must be a non-empty array');
    }

    const names = new Set<string>();
    const locations = set.locations.map((location: unknown, j): Location => {
      const at = `${where}.locations[${j}]`;
      if (!isRecord(location) || !isNonEmptyString(location.name)) {
        return fail(at, 'expected { "name": "...", "roles": [...] }');
      }
      if (names.has(location.name)) return fail(at, `duplicate location "${location.name}"`);
      names.add(location.name);
      const { roles } = location;
      if (!Array.isArray(roles) || roles.length === 0 || !roles.every(isNonEmptyString)) {
        return fail(at, 'roles must be a non-empty array of strings');
      }
      return { name: location.name, roles: [...roles] };
    });

    return { id: set.id, name: set.name, locations };
  });

  return { sets };
}

export function loadLocationCatalog(filePath: string): LocationCatalog {
  return parseLocationCatalog(JSON.parse(readFileSync(filePath, 'utf8')));
}

/** What clients may know about the sets: names and sizes, no roles. */
export function toLocationSetInfo(catalog: LocationCatalog): LocationSetInfo[] {
  return catalog.sets.map((set) => ({
    id: set.id,
    name: set.name,
    locationCount: set.locations.length,
  }));
}
