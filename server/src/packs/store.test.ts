import { describe, expect, it } from 'vitest';
import { PACK_LIMITS, type Pack } from '@party/shared';
import { openDatabase } from '../db/database.js';
import { createPackStore } from './store.js';
import { hashOwnerToken } from '../owner.js';

const builtIn: Pack = {
  id: 'city',
  type: 'locations',
  title: 'Город',
  lang: 'ru',
  items: [{ text: 'Парк', roles: ['Сторож'] }],
  builtIn: true,
  createdAt: null,
  updatedAt: null,
};

const words = (title = 'Мои слова') => ({
  type: 'words',
  title,
  items: ['Кот', 'Пёс', 'Ёж', 'Лис', 'Сыч'].map((text) => ({ text })),
});
const locations = {
  type: 'locations',
  title: 'Мои места',
  lang: 'en',
  items: ['Порт', 'Вокзал', 'Рынок', 'Музей', 'Цирк'].map((text) => ({ text, roles: ['Гость'] })),
};

/** A fresh in-memory store whose clock ticks one minute per call. */
function store() {
  const db = openDatabase(':memory:');
  let minute = 0;
  const now = () => new Date(Date.UTC(2026, 11, 20, 12, minute++)).toISOString();
  return { db, packs: createPackStore(db, [builtIn], now) };
}

describe('pack store', () => {
  it('serves built-in packs by id and lists them', () => {
    const { packs } = store();
    expect(packs.builtIn()).toEqual([builtIn]);
    expect(packs.get('city')).toBe(builtIn);
    expect(packs.get('nope')).toBeUndefined();
  });

  it('creates a pack for its owner and finds it by id', () => {
    const { packs } = store();
    const created = packs.create('token-a', words());
    if (!created.ok) throw new Error(created.error);
    expect(created.pack).toMatchObject({
      type: 'words',
      title: 'Мои слова',
      lang: 'ru',
      builtIn: false,
      createdAt: '2026-12-20T12:00:00.000Z',
      updatedAt: '2026-12-20T12:00:00.000Z',
    });
    expect(created.pack.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(packs.get(created.pack.id)).toEqual(created.pack);
  });

  it('keeps only a hash of the owner token', () => {
    const { db, packs } = store();
    packs.create('secret-token', words());
    const rows = db.prepare('SELECT owner_token_hash FROM packs').all() as { owner_token_hash: string }[];
    expect(rows).toEqual([{ owner_token_hash: hashOwnerToken('secret-token') }]);
    expect(JSON.stringify(db.prepare('SELECT * FROM packs').all())).not.toContain('secret-token');
  });

  it("lists only the owner's packs, oldest first", () => {
    const { packs } = store();
    packs.create('token-a', words('Первый'));
    packs.create('token-b', words('Чужой'));
    packs.create('token-a', locations);
    expect(packs.listOwned('token-a').map((p) => p.title)).toEqual(['Первый', 'Мои места']);
    expect(packs.listOwned('token-c')).toEqual([]);
  });

  it('rejects an invalid pack with the problems', () => {
    const { packs } = store();
    expect(packs.create('token-a', { ...words(), title: '' })).toEqual({
      ok: false,
      error: 'INVALID',
      issues: [{ path: 'title', message: 'Название: пусто' }],
    });
    expect(packs.listOwned('token-a')).toEqual([]);
  });

  it(`allows ${PACK_LIMITS.packsPerOwner} packs per owner`, () => {
    const { packs } = store();
    for (let i = 0; i < PACK_LIMITS.packsPerOwner; i++) expect(packs.create('token-a', words()).ok).toBe(true);
    expect(packs.create('token-a', words())).toEqual({ ok: false, error: 'TOO_MANY_PACKS' });
    expect(packs.create('token-b', words()).ok).toBe(true);
  });

  it('lets only the owner change a pack, even its type', () => {
    const { packs } = store();
    const created = packs.create('token-a', words());
    if (!created.ok) throw new Error(created.error);
    const { id } = created.pack;

    expect(packs.update('token-b', id, locations)).toEqual({ ok: false, error: 'NOT_FOUND' });
    const updated = packs.update('token-a', id, locations);
    if (!updated.ok) throw new Error(updated.error);
    expect(updated.pack).toMatchObject({
      id,
      type: 'locations',
      title: 'Мои места',
      lang: 'en',
      createdAt: '2026-12-20T12:00:00.000Z',
    });
    expect(updated.pack.updatedAt! > updated.pack.createdAt!).toBe(true);
    expect(packs.get(id)).toEqual(updated.pack);
    expect(packs.update('token-a', id, { ...locations, items: [] })).toMatchObject({ ok: false, error: 'INVALID' });
  });

  it('lets only the owner delete a pack', () => {
    const { packs } = store();
    const created = packs.create('token-a', words());
    if (!created.ok) throw new Error(created.error);
    expect(packs.remove('token-b', created.pack.id)).toBe(false);
    expect(packs.remove('token-a', created.pack.id)).toBe(true);
    expect(packs.get(created.pack.id)).toBeUndefined();
    expect(packs.remove('token-a', created.pack.id)).toBe(false);
  });

  it('never changes or deletes a built-in pack', () => {
    const { packs } = store();
    expect(packs.update('token-a', 'city', words())).toEqual({ ok: false, error: 'NOT_FOUND' });
    expect(packs.remove('token-a', 'city')).toBe(false);
    expect(packs.get('city')).toBe(builtIn);
  });
});
