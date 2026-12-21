import { describe, expect, it } from 'vitest';
import { MAX_COMPANIES_PER_OWNER } from '@party/shared';
import { openDatabase } from '../db/database.js';
import { hashOwnerToken, newOwnerToken } from '../owner.js';
import { createCompanyStore } from './store.js';

const NOW = '2026-12-21T20:00:00.000Z';

function store() {
  const db = openDatabase(':memory:');
  return { db, companies: createCompanyStore(db, () => NOW) };
}

describe('company store', () => {
  it('pins a code with a name and finds it again', () => {
    const { companies } = store();
    const token = newOwnerToken();
    expect(companies.get('ABCD')).toBeUndefined();

    const created = companies.create(token, 'ABCD', 'Пятничные');
    expect(created).toEqual({
      ok: true,
      company: { code: 'ABCD', name: 'Пятничные', ownerTokenHash: hashOwnerToken(token), createdAt: NOW },
    });
    expect(companies.get('ABCD')).toEqual(created.ok && created.company);
  });

  it('keeps only a hash of the owner token', () => {
    const { db, companies } = store();
    const token = newOwnerToken();
    companies.create(token, 'ABCD', 'Пятничные');
    const row = db.prepare('SELECT * FROM companies').get() as Record<string, unknown>;
    expect(JSON.stringify(row)).not.toContain(token);
    expect(row.owner_token_hash).toBe(hashOwnerToken(token));
  });

  it('never pins the same code twice', () => {
    const { companies } = store();
    companies.create(newOwnerToken(), 'ABCD', 'Первые');
    expect(companies.create(newOwnerToken(), 'ABCD', 'Вторые')).toEqual({ ok: false, error: 'CODE_TAKEN' });
    expect(companies.get('ABCD')?.name).toBe('Первые');
  });

  it(`allows ${MAX_COMPANIES_PER_OWNER} companies per owner`, () => {
    const { companies } = store();
    const token = newOwnerToken();
    for (let i = 0; i < MAX_COMPANIES_PER_OWNER; i++) {
      expect(companies.create(token, `AAA${'BCDEFGHJKLMN'[i]}`, `Компания ${i}`).ok).toBe(true);
    }
    expect(companies.create(token, 'ZZZZ', 'Лишняя')).toEqual({ ok: false, error: 'TOO_MANY_COMPANIES' });
    expect(companies.create(newOwnerToken(), 'ZZZZ', 'Чужая').ok).toBe(true); // others still can
  });
});
