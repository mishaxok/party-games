// Companies: pinned rooms with a permanent code and a name (SPEC 4). The table says which codes
// are taken and by whom, and keeps the game played last and the settings of every game; the room
// itself lives in memory while someone is in it.
import { MAX_COMPANIES_PER_OWNER, SPY } from '@party/shared';
import { transaction, type Database } from '../db/database.js';
import { hashOwnerToken } from '../owner.js';

export interface Company {
  code: string;
  name: string;
  /** SHA-256 of the owner's token: to recognise the owner when they come in. */
  ownerTokenHash: string;
  createdAt: string;
  /** The id of the game its room played last; null: not saved yet. */
  lastGame: string | null;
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
  /** Remembers that the room plays this game (its id) with these settings, so that it opens with them again. */
  saveSettings(code: string, game: string, settings: object): void;
  /**
   * The settings of a game as last saved, or null if none or unreadable.
   * Not trusted: an older version may have written them (see restoreSlot in core/game.ts).
   */
  settingsOf(code: string, game: string): unknown;
  /** Remembers what the game wants to know next time (`toKeep` in core/game.ts). Only after `saveSettings` of the same game. */
  saveMemory(code: string, game: string, memory: object): void;
  /** As last saved, or null if none or unreadable. Not trusted, like the settings. */
  memoryOf(code: string, game: string): unknown;
}

interface CompanyRow {
  code: string;
  name: string;
  owner_token_hash: string;
  created_at: string;
  last_game: string | null;
}

function parseJson(json: string | null | undefined): unknown {
  if (json == null) return null;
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
    'SELECT code, name, owner_token_hash, created_at, last_game FROM companies WHERE code = ?',
  );
  const countOwned = db.prepare('SELECT count(*) AS n FROM companies WHERE owner_token_hash = ?');
  const remove = db.prepare('DELETE FROM companies WHERE code = ? AND owner_token_hash = ?');
  const updateLastGame = db.prepare('UPDATE companies SET last_game = ? WHERE code = ?');
  // "Spy" was the first game of companies: its settings are in the company's own row (migrations 5 and 7).
  const selectSpySettings = db.prepare('SELECT settings FROM companies WHERE code = ?');
  const updateSpySettings = db.prepare('UPDATE companies SET settings = ? WHERE code = ?');
  const selectSettings = db.prepare('SELECT settings FROM company_games WHERE company_code = ? AND game = ?');
  // SELECT instead of VALUES: a company that is gone gets no row, and it is not an error.
  const upsertSettings = db.prepare(`
    INSERT INTO company_games (company_code, game, settings)
    SELECT code, ?, ? FROM companies WHERE code = ?
    ON CONFLICT (company_code, game) DO UPDATE SET settings = excluded.settings
  `);
  const updateMemory = db.prepare('UPDATE company_games SET memory = ? WHERE company_code = ? AND game = ?');
  const selectMemory = db.prepare('SELECT memory FROM company_games WHERE company_code = ? AND game = ?');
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
        lastGame: row.last_game,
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
      const company: Company = { code, name, ownerTokenHash: owner, createdAt: now(), lastGame: null };
      insert.run(code, name, owner, company.createdAt);
      return { ok: true, company };
    },

    remove(code, ownerTokenHash) {
      return remove.run(code, ownerTokenHash).changes > 0;
    },

    saveSettings(code, game, settings) {
      const json = JSON.stringify(settings);
      transaction(db, () => {
        if (game === SPY.id) updateSpySettings.run(json, code);
        else upsertSettings.run(game, json, code);
        updateLastGame.run(game, code);
      });
    },

    settingsOf(code, game) {
      const row = game === SPY.id ? selectSpySettings.get(code) : selectSettings.get(code, game);
      return parseJson((row as { settings: string | null } | undefined)?.settings);
    },

    saveMemory(code, game, memory) {
      updateMemory.run(JSON.stringify(memory), code, game);
    },

    memoryOf(code, game) {
      return parseJson((selectMemory.get(code, game) as { memory: string | null } | undefined)?.memory);
    },
  };
}
