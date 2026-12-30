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
      issues: [{ path: 'title', code: 'EMPTY' }],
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

describe('sharing a pack by a code', () => {
  function shared() {
    const { db, packs } = store();
    const created = packs.create('token-a', { ...locations });
    if (!created.ok) throw new Error(created.error);
    const { id } = created.pack;
    return { db, packs, id, code: packs.share('token-a', id)! };
  }

  it('gives four letters, the same ones every time; only the owner can', () => {
    const { packs, id, code } = shared();
    expect(code).toMatch(/^[A-HJ-NP-Z]{4}$/);
    expect(packs.share('token-a', id)).toBe(code);
    expect(packs.listOwned('token-a')[0]!.shareCode).toBe(code);
    expect(packs.share('token-b', id)).toBeNull();
    expect(packs.unshare('token-b', id)).toBe(false);
    expect(packs.share('token-a', 'city')).toBeNull(); // built-in
  });

  it('finds the pack however the code was typed; packs without a code are never found', () => {
    const { packs, id, code } = shared();
    packs.create('token-a', words());
    expect(packs.findShared(` ${code.toLowerCase()} `)?.id).toBe(id);
    for (const wrong of ['', 'null', 'I0I0']) expect(packs.findShared(wrong)).toBeUndefined();
  });

  it('a copy is independent of the original, both ways, and is not shared itself', () => {
    const { packs, id, code } = shared();
    const copy = packs.copyShared('token-b', code);
    if (!copy.ok) throw new Error(copy.error);
    expect(copy.pack).toMatchObject({ title: 'Мои места', lang: 'en', type: 'locations' });
    expect(copy.pack.id).not.toBe(id);
    expect(packs.listOwned('token-b')[0]!.shareCode).toBeUndefined();

    packs.update('token-b', copy.pack.id, words('Переделал'));
    expect(packs.get(id)!.title).toBe('Мои места');
    packs.remove('token-a', id);
    expect(packs.get(copy.pack.id)!.title).toBe('Переделал');
  });

  it('editing keeps the code, and it gives the pack as it is now', () => {
    const { packs, id, code } = shared();
    packs.update('token-a', id, words('Новое имя'));
    expect(packs.findShared(code)).toMatchObject({ id, title: 'Новое имя' });
  });

  it('the code stops working when turned off or when the pack is deleted', () => {
    const { packs, id, code } = shared();
    expect(packs.unshare('token-a', id)).toBe(true);
    expect(packs.findShared(code)).toBeUndefined();
    expect(packs.copyShared('token-b', code)).toEqual({ ok: false, error: 'NOT_FOUND' });
    const next = packs.share('token-a', id)!;
    packs.remove('token-a', id);
    expect(packs.findShared(next)).toBeUndefined();
  });

  it('a copy counts towards the limit of packs', () => {
    const { packs, code } = shared();
    for (let i = 0; i < PACK_LIMITS.packsPerOwner; i++) packs.create('token-b', words(`Пак ${i}`));
    expect(packs.copyShared('token-b', code)).toEqual({ ok: false, error: 'TOO_MANY_PACKS' });
  });
});

describe('packs of questions', () => {
  const questions = (title = 'Наши вопросы') => ({
    type: 'questions',
    title,
    items: [
      ...['Кто опоздает?', 'Кто уснёт?', 'Кто споёт?'].map((text) => ({ text })),
      { text: 'Кот пишет: ___' },
      { text: 'Что {hero} ест?', options: ['Суп', 'Торт'] },
    ],
  });
  const made = (packs: ReturnType<typeof store>['packs'], input: unknown) => {
    const created = packs.create('token-a', input);
    if (!created.ok) throw new Error(created.error);
    return created.pack;
  };

  it('live in a table of their own, next to the others in the list', () => {
    const { db, packs } = store();
    const all = [made(packs, words()), made(packs, questions()), made(packs, locations)];
    expect(packs.listOwned('token-a')).toEqual(all);
    expect(packs.get(all[1]!.id)).toEqual(all[1]);
    expect(db.prepare('SELECT count(*) AS n FROM packs').get()).toEqual({ n: 2 });
    expect(db.prepare('SELECT count(*) AS n FROM question_packs').get()).toEqual({ n: 1 });
  });

  it('are changed, shared, copied and deleted as the others, by the owner only', () => {
    const { packs } = store();
    const { id } = made(packs, questions());
    expect(packs.update('token-b', id, questions('Чужие'))).toEqual({ ok: false, error: 'NOT_FOUND' });
    expect(packs.update('token-a', id, questions('Новые'))).toMatchObject({ ok: true, pack: { id, title: 'Новые' } });
    const code = packs.share('token-a', id)!;
    expect(packs.findShared(code)).toMatchObject({ id });
    expect(packs.copyShared('token-b', code)).toMatchObject({ ok: true, pack: { type: 'questions', title: 'Новые' } });
    expect(packs.unshare('token-b', id)).toBe(false);
    expect(packs.unshare('token-a', id)).toBe(true);
    expect(packs.findShared(code)).toBeUndefined();
    expect(packs.remove('token-b', id)).toBe(false);
    expect(packs.remove('token-a', id)).toBe(true);
    expect(packs.get(id)).toBeUndefined();
  });

  it('do not turn into words, nor words into questions', () => {
    const { packs } = store();
    const [ours, theirs] = [made(packs, questions()), made(packs, words())];
    for (const [id, input] of [[ours.id, words()], [theirs.id, questions()]] as const) {
      expect(packs.update('token-a', id, input)).toMatchObject({ ok: false, error: 'INVALID', issues: [{ path: 'type' }] });
      expect(packs.update('token-b', id, input)).toEqual({ ok: false, error: 'NOT_FOUND' });
    }
    expect(packs.listOwned('token-a')).toEqual([ours, theirs]);
  });

  it('count towards the same limit', () => {
    const { packs } = store();
    for (let i = 0; i < PACK_LIMITS.packsPerOwner; i++) made(packs, i % 2 ? words() : questions());
    expect(packs.create('token-a', questions())).toEqual({ ok: false, error: 'TOO_MANY_PACKS' });
    expect(packs.create('token-a', words())).toEqual({ ok: false, error: 'TOO_MANY_PACKS' });
  });
});
