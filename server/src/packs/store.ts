// All packs behind one interface: built-in ones (content/packs, read-only) and players' own
// (the tables "packs" and, for questions, "question_packs"). A game asks for a pack by id and doesn't
// care where it lives.
import { randomInt, randomUUID } from 'node:crypto';
import { checkPack, PACK_CODE_LENGTH, PACK_LIMITS, type Pack, type PackInput, type PackIssue, type PackType } from '@party/shared';
import { generateCode, normalizeCode } from '../codes.js';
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
  /** The code friends copy this pack by: the one it has, or a new one. null: not the owner's pack. */
  share(ownerToken: string, id: string): string | null;
  /** Turns the code off (sharing again gives another one). False: not the owner's pack. */
  unshare(ownerToken: string, id: string): boolean;
  /** Whose code this is, however it was typed. */
  findShared(code: string): Pack | undefined;
  /** A copy of the shared pack for this owner; it lives on its own from now on. */
  copyShared(ownerToken: string, code: string): PackChangeResult;
}

interface PackRow {
  id: string;
  type: string;
  title: string;
  lang: string;
  items: string;
  created_at: string;
  updated_at: string;
  share_code: string | null;
}

const COLUMNS = 'id, type, title, lang, items, created_at, updated_at, share_code';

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
    ...(row.share_code === null ? {} : { shareCode: row.share_code }),
  } as Pack;
}

export function createPackStore(
  db: Database,
  builtIns: readonly Pack[],
  /** Tests pass their own clock. */
  now: () => string = () => new Date().toISOString(),
): PackStore {
  const builtInById = new Map(builtIns.map((pack) => [pack.id, pack]));

  /** The statements of one table; both have the same columns. */
  const tableOf = (TABLE: 'packs' | 'question_packs') => ({
    selectOne: db.prepare(`SELECT ${COLUMNS} FROM ${TABLE} WHERE id = ?`),
    selectOwned: db.prepare(`SELECT ${COLUMNS} FROM ${TABLE} WHERE owner_token_hash = ?`),
    countOwned: db.prepare(`SELECT count(*) AS n FROM ${TABLE} WHERE owner_token_hash = ?`),
    insert: db.prepare(
      `INSERT INTO ${TABLE} (id, owner_token_hash, type, title, lang, items, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ),
    change: db.prepare(
      `UPDATE ${TABLE} SET type = ?, title = ?, lang = ?, items = ?, updated_at = ?
       WHERE id = ? AND owner_token_hash = ?`,
    ),
    remove: db.prepare(`DELETE FROM ${TABLE} WHERE id = ? AND owner_token_hash = ?`),
    selectShared: db.prepare(`SELECT ${COLUMNS} FROM ${TABLE} WHERE share_code = ?`),
    setShareCode: db.prepare(`UPDATE ${TABLE} SET share_code = ? WHERE id = ? AND owner_token_hash = ?`),
  });
  const spyPacks = tableOf('packs');
  const questionPacks = tableOf('question_packs');
  const tables = [spyPacks, questionPacks];
  const tableFor = (type: PackType) => (type === 'questions' ? questionPacks : spyPacks);

  /** A pack is in one of the tables: the first answer there is. */
  function firstOf(select: (table: (typeof tables)[number]) => unknown): Pack | undefined {
    for (const table of tables) {
      const row = select(table) as PackRow | undefined;
      if (row) return toPack(row);
    }
    return undefined;
  }

  /** Oldest first, whatever table they are in. */
  const listOwnedByHash = (ownerTokenHash: string) =>
    tables
      .flatMap((table) => table.selectOwned.all(ownerTokenHash) as unknown as PackRow[])
      .sort((a, b) => (a.created_at + a.id < b.created_at + b.id ? -1 : 1))
      .map(toPack);

  const values = (pack: PackInput) => [pack.type, pack.title, pack.lang, JSON.stringify(pack.items)] as const;

  function findShared(code: string): Pack | undefined {
    return firstOf((table) => table.selectShared.get(normalizeCode(code)));
  }

  function create(ownerToken: string, input: unknown): PackChangeResult {
    const checked = checkPack(input);
    if (!checked.ok) return { ok: false, error: 'INVALID', issues: checked.issues };
    const owner = hashOwnerToken(ownerToken);
    const n = tables.reduce((sum, table) => sum + (table.countOwned.get(owner) as { n: number }).n, 0);
    if (n >= PACK_LIMITS.packsPerOwner) return { ok: false, error: 'TOO_MANY_PACKS' };

    const id = randomUUID();
    const time = now();
    tableFor(checked.pack.type).insert.run(id, owner, ...values(checked.pack), time, time);
    return { ok: true, pack: { ...checked.pack, id, builtIn: false, createdAt: time, updatedAt: time } };
  }

  return {
    builtIn: () => builtIns,

    get(id) {
      const builtIn = builtInById.get(id);
      if (builtIn) return builtIn;
      return firstOf((table) => table.selectOne.get(id));
    },

    listOwned: (ownerToken) => listOwnedByHash(hashOwnerToken(ownerToken)),
    listOwnedByHash,

    create,

    update(ownerToken, id, input) {
      const checked = checkPack(input);
      if (!checked.ok) return { ok: false, error: 'INVALID', issues: checked.issues };
      const table = tableFor(checked.pack.type);
      const { changes } = table.change.run(...values(checked.pack), now(), id, hashOwnerToken(ownerToken));
      if (changes > 0) return { ok: true, pack: toPack(table.selectOne.get(id) as unknown as PackRow) };
      // Locations may become words, but questions are for another game and live elsewhere.
      const isOwned = listOwnedByHash(hashOwnerToken(ownerToken)).some((pack) => pack.id === id);
      return isOwned ? { ok: false, error: 'INVALID', issues: [{ path: 'type', code: 'WRONG_SHAPE' }] } : { ok: false, error: 'NOT_FOUND' };
    },

    remove(ownerToken, id) {
      return tables.some((table) => table.remove.run(id, hashOwnerToken(ownerToken)).changes > 0);
    },

    share(ownerToken, id) {
      const pack = listOwnedByHash(hashOwnerToken(ownerToken)).find((p) => p.id === id);
      if (!pack) return null;
      if (pack.shareCode) return pack.shareCode;
      // A code opens the pack to whoever knows it, so it must not be predictable (Math.random is).
      const random = () => randomInt(2 ** 32) / 2 ** 32;
      const code = generateCode(PACK_CODE_LENGTH, (c) => findShared(c) !== undefined, random);
      tableFor(pack.type).setShareCode.run(code, id, hashOwnerToken(ownerToken));
      return code;
    },

    unshare(ownerToken, id) {
      return tables.some((table) => table.setShareCode.run(null, id, hashOwnerToken(ownerToken)).changes > 0);
    },

    findShared,

    copyShared(ownerToken, code) {
      const pack = findShared(code);
      if (!pack) return { ok: false, error: 'NOT_FOUND' };
      const { type, title, lang, items } = pack;
      return create(ownerToken, { type, title, lang, items });
    },
  };
}
