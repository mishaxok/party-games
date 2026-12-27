// Companies: pinned rooms with a permanent code and a name (SPEC 4). The table says which codes
// are taken and by whom, and keeps the room's last settings; the room itself lives in memory
// while someone is in it.
import { MAX_COMPANIES_PER_OWNER, type RoomSettings } from '@party/shared';
import type { Database } from '../db/database.js';
import { hashOwnerToken } from '../owner.js';

export interface Company {
  code: string;
  name: string;
  /** SHA-256 of the owner's token: to recognise the owner when they come in. */
  ownerTokenHash: string;
  createdAt: string;
  /**
   * The room's settings as last saved (saveSettings), or null if none or unreadable.
   * Not trusted: an older version may have written them (see restoreSettings in games/spy/settings.ts).
   */
  settings: unknown;
}

export type CreateCompanyResult =
  | { ok: true; company: Company }
  | { ok: false; error: 'TOO_MANY_COMPANIES' | 'CODE_TAKEN' };

export interface CompanyStore {
  get(code: string): Company | undefined;
  /** The name is checked by the caller (rooms.ts normalizeCompanyName). */
  create(ownerToken: string, code: string, name: string): CreateCompanyResult;
  /**
   * Deletes the company if this is its owner (SHA-256 of the token, as kept in the room).
   * Everything recorded about it goes too: its tables reference companies ON DELETE CASCADE.
   */
  remove(code: string, ownerTokenHash: string): boolean;
  /** Remembers the room's settings, so that it opens with them again. */
  saveSettings(code: string, settings: RoomSettings): void;
}

interface CompanyRow {
  code: string;
  name: string;
  owner_token_hash: string;
  created_at: string;
  settings: string | null;
}

function parseSettings(json: string | null): unknown {
  if (json === null) return null;
  try {
    return JSON.parse(json) as unknown;
  } catch {
    return null;
  }
}

export function createCompanyStore(
  db: Database,
  /** Tests pass their own clock. */
  now: () => string = () => new Date().toISOString(),
): CompanyStore {
  const selectOne = db.prepare(
    'SELECT code, name, owner_token_hash, created_at, settings FROM companies WHERE code = ?',
  );
  const countOwned = db.prepare('SELECT count(*) AS n FROM companies WHERE owner_token_hash = ?');
  const remove = db.prepare('DELETE FROM companies WHERE code = ? AND owner_token_hash = ?');
  const updateSettings = db.prepare('UPDATE companies SET settings = ? WHERE code = ?');
  const insert = db.prepare(
    'INSERT INTO companies (code, name, owner_token_hash, created_at) VALUES (?, ?, ?, ?)',
  );

  function get(code: string): Company | undefined {
    const row = selectOne.get(code) as CompanyRow | undefined;
    return (
      row && {
        code: row.code,
        name: row.name,
        ownerTokenHash: row.owner_token_hash,
        createdAt: row.created_at,
        settings: parseSettings(row.settings),
      }
    );
  }

  return {
    get,

    create(ownerToken, code, name) {
      const owner = hashOwnerToken(ownerToken);
      if (get(code)) return { ok: false, error: 'CODE_TAKEN' };
      const { n } = countOwned.get(owner) as { n: number };
      if (n >= MAX_COMPANIES_PER_OWNER) return { ok: false, error: 'TOO_MANY_COMPANIES' };
      const company: Company = { code, name, ownerTokenHash: owner, createdAt: now(), settings: null };
      insert.run(code, name, owner, company.createdAt);
      return { ok: true, company };
    },

    remove(code, ownerTokenHash) {
      return remove.run(code, ownerTokenHash).changes > 0;
    },

    saveSettings(code, settings) {
      updateSettings.run(JSON.stringify(settings), code);
    },
  };
}
