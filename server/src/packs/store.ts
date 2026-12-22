// All packs behind one interface: built-in ones (content/packs, read-only) and players' own
// (the "packs" table). A game asks for a pack by id and doesn't care where it lives.
import { randomUUID } from 'node:crypto';
import { checkPack, PACK_LIMITS, type Pack, type PackInput, type PackIssue } from '@party/shared';
import type { Database } from '../db/database.js';
import { hashOwnerToken } from '../owner.js';

export type PackChangeResult =
  | { ok: true; pack: Pack }
  | { ok: false; error: 'INVALID'; issues: PackIssue[] }
  | { ok: false; error: 'TOO_MANY_PACKS' | 'NOT_FOUND' };

export interface PackStore {
  /** Built-in packs, in file name order. */
  builtIn(): readonly Pack[];
  /** Any pack by id: built-in or a player's own. */
  get(id: string): Pack | undefined;
  /** The packs of whoever holds this token, oldest first. */
  listOwned(ownerToken: string): Pack[];
  /** The same by the token's SHA-256, as a company keeps it (its owner's packs). */
  listOwnedByHash(ownerTokenHash: string): Pack[];
  create(ownerToken: string, input: unknown): PackChangeResult;
  /** Only the owner can change a pack; built-in packs can't be changed (NOT_FOUND). */
  update(ownerToken: string, id: string, input: unknown): PackChangeResult;
  /** True if the owner had such a pack and it is gone now. */
  remove(ownerToken: string, id: string): boolean;
}

interface PackRow {
  id: string;
  type: string;
  title: string;
  lang: string;
  items: string;
  created_at: string;
  updated_at: string;
}

const COLUMNS = 'id, type, title, lang, items, created_at, updated_at';

/** Rows were checked by the schema before they were written, so they are trusted here. */
function toPack(row: PackRow): Pack {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    lang: row.lang,
    items: JSON.parse(row.items) as unknown,
    builtIn: false,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  } as Pack;
}

export function createPackStore(
  db: Database,
  builtIns: readonly Pack[],
  /** Tests pass their own clock. */
  now: () => string = () => new Date().toISOString(),
): PackStore {
  const builtInById = new Map(builtIns.map((pack) => [pack.id, pack]));

  const selectOne = db.prepare(`SELECT ${COLUMNS} FROM packs WHERE id = ?`);
  const selectOwned = db.prepare(
    `SELECT ${COLUMNS} FROM packs WHERE owner_token_hash = ? ORDER BY created_at, id`,
  );
  const countOwned = db.prepare('SELECT count(*) AS n FROM packs WHERE owner_token_hash = ?');
  const insert = db.prepare(
    `INSERT INTO packs (id, owner_token_hash, type, title, lang, items, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const change = db.prepare(
    `UPDATE packs SET type = ?, title = ?, lang = ?, items = ?, updated_at = ?
     WHERE id = ? AND owner_token_hash = ?`,
  );
  const remove = db.prepare('DELETE FROM packs WHERE id = ? AND owner_token_hash = ?');

  const listOwnedByHash = (ownerTokenHash: string) =>
    (selectOwned.all(ownerTokenHash) as unknown as PackRow[]).map(toPack);

  const values = (pack: PackInput) => [pack.type, pack.title, pack.lang, JSON.stringify(pack.items)] as const;

  return {
    builtIn: () => builtIns,

    get(id) {
      const builtIn = builtInById.get(id);
      if (builtIn) return builtIn;
      const row = selectOne.get(id) as PackRow | undefined;
      return row && toPack(row);
    },

    listOwned: (ownerToken) => listOwnedByHash(hashOwnerToken(ownerToken)),
    listOwnedByHash,

    create(ownerToken, input) {
      const checked = checkPack(input);
      if (!checked.ok) return { ok: false, error: 'INVALID', issues: checked.issues };
      const owner = hashOwnerToken(ownerToken);
      const { n } = countOwned.get(owner) as { n: number };
      if (n >= PACK_LIMITS.packsPerOwner) return { ok: false, error: 'TOO_MANY_PACKS' };

      const id = randomUUID();
      const time = now();
      insert.run(id, owner, ...values(checked.pack), time, time);
      return { ok: true, pack: { ...checked.pack, id, builtIn: false, createdAt: time, updatedAt: time } };
    },

    update(ownerToken, id, input) {
      const checked = checkPack(input);
      if (!checked.ok) return { ok: false, error: 'INVALID', issues: checked.issues };
      const { changes } = change.run(...values(checked.pack), now(), id, hashOwnerToken(ownerToken));
      if (changes === 0) return { ok: false, error: 'NOT_FOUND' };
      return { ok: true, pack: toPack(selectOne.get(id) as unknown as PackRow) };
    },

    remove(ownerToken, id) {
      return remove.run(id, hashOwnerToken(ownerToken)).changes > 0;
    },
  };
}
