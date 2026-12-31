// SQL injection: what players type must never become a part of a query.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createCompanyStore } from '../companies/store.js';
import { createPackStore } from '../packs/store.js';
import { createStatsQueries } from '../stats/queries.js';
import { createWhoStatsQueries } from '../stats/whoQueries.js';
import { openDatabase } from './database.js';

const NASTY = ["'; DROP TABLE packs; --", "' OR '1'='1", '" OR ""="', "x') UNION SELECT 1 --", '%_\\'];

describe('SQL injection', () => {
  // The three exceptions are our own constants: the list of columns, which of the two tables of packs, and a migration's number.
  it('queries are fixed texts: values go in only through "?"', () => {
    const src = fileURLToPath(new URL('..', import.meta.url));
    const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts') && !f.includes('.test.'));
    let queries = 0;
    for (const file of files) {
      const text = readFileSync(`${src}/${file}`, 'utf8');
      for (const [, argument] of text.matchAll(/\.(?:prepare|exec)\(\s*((?:'[^']*'|`[^`]*`|"[^"]*"|[^)'"`])*)/g)) {
        if (!/['"`]/.test(argument!)) continue; // a regular expression's exec(text), or a migration's text
        queries++;
        const inserted = [...argument!.matchAll(/\$\{([^}]*)\}/g)].map((m) => m[1]);
        expect(inserted.filter((name) => name !== 'COLUMNS' && name !== 'TABLE' && name !== 'm.version'), file).toEqual([]);
        expect(argument, file).not.toMatch(/['"`]\s*\+|\+\s*['"`]/);
      }
    }
    expect(queries).toBeGreaterThan(25);
  });

  it('nasty texts are stored as they are and open nothing', () => {
    const db = openDatabase(':memory:');
    const packs = createPackStore(db, []);
    const companies = createCompanyStore(db);
    const mine = packs.create('owner', {
      type: 'words',
      title: NASTY[0],
      lang: 'ru',
      items: [...NASTY].map((text) => ({ text })),
    });
    if (!mine.ok) throw new Error(mine.error);
    expect(mine.pack.items.map((item) => item.text)).toEqual(NASTY);
    const questions = packs.create('asker', { type: 'questions', title: NASTY[0], items: NASTY.map((text) => ({ text })) });
    expect(questions).toMatchObject({ ok: true, pack: { items: NASTY.map((text) => ({ text })) } });
    expect(companies.create('owner', 'ABCD', NASTY[0]!).ok).toBe(true);

    for (const text of NASTY) {
      expect(packs.listOwned(text)).toEqual([]);
      expect(packs.get(text)).toBeUndefined();
      expect(packs.findShared(text)).toBeUndefined();
      expect(packs.remove(text, mine.pack.id)).toBe(false);
      expect(packs.remove('owner', text)).toBe(false);
      expect(packs.unshare('asker', text)).toBe(false);
      expect(companies.get(text)).toBeUndefined();
      expect(createStatsQueries(db).companyStats(text).rounds).toBe(0);
      expect(createWhoStatsQueries(db).companyStats(text).trips).toBe(0);
    }
    expect(packs.listOwned('owner')).toHaveLength(1);
    expect(packs.listOwned('asker')).toHaveLength(1);
    expect(companies.get('ABCD')?.name).toBe(NASTY[0]);
  });
});
