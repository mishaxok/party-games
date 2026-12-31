// A player of a company is a name, case ignored (SPEC, clarification 12): the room's player ids
// live one session only, but friends come back under the same names.
import type { Database } from '../db/database.js';

/**
 * Who the name is: the key in company_players.name_key. Spaces as in the room (normalizeName),
 * case ignored like NAME_TAKEN in a room. In JavaScript: SQLite's lower() knows only Latin letters.
 */
export function playerKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** For one record: a name → the id of that player in the company, new or known. */
export function companyPlayers(db: Database): (companyCode: string) => (name: string) => number {
  // An existing row gets the newest spelling.
  const upsert = db.prepare(
    `INSERT INTO company_players (company_code, name, name_key) VALUES (?, ?, ?)
     ON CONFLICT (company_code, name_key) DO UPDATE SET name = excluded.name
     RETURNING id`,
  );
  return (companyCode) => {
    // Each name once per record: its first spelling wins.
    const ids = new Map<string, number>();
    return (name) => {
      const key = playerKey(name);
      let id = ids.get(key);
      if (id === undefined) {
        id = (upsert.get(companyCode, name, key) as { id: number }).id;
        ids.set(key, id);
      }
      return id;
    };
  };
}
