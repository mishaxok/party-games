// A player of a company is a name, case ignored (SPEC, clarification 12): the room's player ids
// live one session only, but friends come back under the same names.

/**
 * Who the name is: the key in company_players.name_key. Spaces as in the room (normalizeName),
 * case ignored like NAME_TAKEN in a room. In JavaScript: SQLite's lower() knows only Latin letters.
 */
export function playerKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}
