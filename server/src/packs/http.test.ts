import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PACK_LIMITS, type Pack, type PackResponse } from '@party/shared';
import { openDatabase } from '../db/database.js';
import { createLogger, silentLogger } from '../logger.js';
import { createPacksApi } from './http.js';
import { createRateLimiter } from './rateLimit.js';
import { createPackStore } from './store.js';
import { hashOwnerToken, newOwnerToken } from '../owner.js';

const words = (title = 'Мои слова') => ({
  type: 'words',
  title,
  items: ['Кот', 'Пёс', 'Ёж', 'Лис', 'Сыч'].map((text) => ({ text })),
});

describe('/api/packs', () => {
  let server: Server;
  let url: string;
  let db: ReturnType<typeof openDatabase>;
  let logLines: string[];

  beforeEach(async () => {
    db = openDatabase(':memory:');
    const builtIn: Pack = {
      ...words('Встроенный'),
      type: 'words',
      lang: 'ru',
      id: 'city',
      builtIn: true,
      createdAt: null,
      updatedAt: null,
    };
    logLines = [];
    const log = createLogger({ destination: { write: (line: string) => void logLines.push(line) } });
    const api = createPacksApi(
      createPackStore(db, [builtIn]),
      log,
      createRateLimiter({ limit: 1000, windowMs: 60_000 }),
    );
    server = createServer((req, res) => {
      void api.handle(req, res).then((handled) => {
        if (!handled) res.writeHead(418).end();
      });
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    url = `http://localhost:${(server.address() as AddressInfo).port}/api/packs`;
  });

  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  /** A request to the API; `token` goes into the Authorization header. */
  async function call(method: string, path = '', options: { token?: string; body?: unknown; headers?: Record<string, string> } = {}) {
    const headers: Record<string, string> = { ...options.headers };
    if (options.token) headers.authorization = `Bearer ${options.token}`;
    if (options.body !== undefined) headers['content-type'] ??= 'application/json';
    const res = await fetch(url + path, {
      method,
      headers,
      body: options.body === undefined ? undefined : typeof options.body === 'string' ? options.body : JSON.stringify(options.body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? (JSON.parse(text) as Record<string, unknown>) : null, headers: res.headers };
  }

  /** Creates a pack for a new owner: the server issues the token. */
  async function newOwnerWithPack() {
    const { status, body } = await call('POST', '', { body: words() });
    expect(status).toBe(201);
    const { pack, ownerToken } = body as unknown as PackResponse;
    return { pack, token: ownerToken! };
  }

  it('gives the first pack of a new owner a token, and only a hash of it is stored', async () => {
    const { pack, token } = await newOwnerWithPack();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(pack).toMatchObject({ title: 'Мои слова', type: 'words', builtIn: false });

    const rows = db.prepare('SELECT owner_token_hash FROM packs').all();
    expect(rows).toEqual([{ owner_token_hash: hashOwnerToken(token) }]);
    expect(JSON.stringify(db.prepare('SELECT * FROM packs').all())).not.toContain(token);
  });

  it('creates more packs with the same token, without issuing a new one', async () => {
    const { token } = await newOwnerWithPack();
    const second = await call('POST', '', { token, body: words('Второй') });
    expect(second.status).toBe(201);
    expect(second.body).not.toHaveProperty('ownerToken');

    const list = await call('GET', '', { token });
    expect((list.body!.packs as Pack[]).map((p) => p.title)).toEqual(['Мои слова', 'Второй']);
  });

  it("someone else's token can't read, change or delete a pack", async () => {
    const { pack, token } = await newOwnerWithPack();
    const stranger = newOwnerToken();
    const notFound = { status: 404, body: { error: 'NOT_FOUND' } };

    expect(await call('GET', '', { token: stranger })).toMatchObject({ status: 200, body: { packs: [] } });
    expect(await call('GET', `/${pack.id}`, { token: stranger })).toMatchObject(notFound);
    expect(await call('PUT', `/${pack.id}`, { token: stranger, body: words('Чужое') })).toMatchObject(notFound);
    expect(await call('DELETE', `/${pack.id}`, { token: stranger })).toMatchObject(notFound);
    // Without any token: the same.
    expect(await call('GET', `/${pack.id}`)).toMatchObject(notFound);
    expect(await call('PUT', `/${pack.id}`, { body: words('Чужое') })).toMatchObject(notFound);
    expect(await call('DELETE', `/${pack.id}`)).toMatchObject(notFound);

    // The pack is untouched.
    const own = await call('GET', `/${pack.id}`, { token });
    expect(own).toMatchObject({ status: 200, body: { pack: { title: 'Мои слова' } } });
  });

  it('lets the owner read, change and delete the pack', async () => {
    const { pack, token } = await newOwnerWithPack();
    const changed = await call('PUT', `/${pack.id}`, { token, body: { ...words('Новое'), lang: 'en' } });
    expect(changed).toMatchObject({ status: 200, body: { pack: { id: pack.id, title: 'Новое', lang: 'en' } } });

    expect(await call('DELETE', `/${pack.id}`, { token })).toMatchObject({ status: 204, body: null });
    expect(await call('GET', `/${pack.id}`, { token })).toMatchObject({ status: 404 });
    expect(await call('DELETE', `/${pack.id}`, { token })).toMatchObject({ status: 404 });
  });

  it('checks every pack with the shared schema and says what is wrong', async () => {
    const { token } = await newOwnerWithPack();
    const bad = await call('POST', '', { token, body: { ...words(), title: 'Н'.repeat(PACK_LIMITS.titleMax + 1) } });
    expect(bad).toEqual(
      expect.objectContaining({
        status: 400,
        body: { error: 'INVALID', issues: [{ path: 'title', message: 'Название: не длиннее 50 символов' }] },
      }),
    );
    // A new owner with an invalid pack gets no token: nothing was created.
    const badNew = await call('POST', '', { body: { ...words(), items: [] } });
    expect(badNew).toMatchObject({ status: 400, body: { error: 'INVALID' } });
    expect(badNew.body).not.toHaveProperty('ownerToken');
  });

  it(`stops at ${PACK_LIMITS.packsPerOwner} packs per owner`, async () => {
    const { token } = await newOwnerWithPack();
    for (let i = 1; i < PACK_LIMITS.packsPerOwner; i++) {
      expect((await call('POST', '', { token, body: words() })).status).toBe(201);
    }
    expect(await call('POST', '', { token, body: words() })).toMatchObject({
      status: 409,
      body: { error: 'TOO_MANY_PACKS' },
    });
  });

  it("never touches a built-in pack, and doesn't serve it here", async () => {
    const { token } = await newOwnerWithPack();
    expect(await call('PUT', '/city', { token, body: words() })).toMatchObject({ status: 404 });
    expect(await call('DELETE', '/city', { token })).toMatchObject({ status: 404 });
    expect(await call('GET', '/city', { token })).toMatchObject({ status: 404 });
  });

  it('refuses tokens it could not have issued, bodies that are not JSON, and odd requests', async () => {
    expect(await call('GET', '', { token: 'short' })).toMatchObject({ status: 401, body: { error: 'UNAUTHORIZED' } });
    expect(await call('POST', '', { body: '{oops' })).toMatchObject({ status: 400, body: { error: 'BAD_REQUEST' } });
    expect(await call('POST', '', { body: words(), headers: { 'content-type': 'text/plain' } })).toMatchObject({
      status: 415,
    });
    expect(await call('PATCH', '/x', { body: words() })).toMatchObject({ status: 405 });
    expect(await call('POST', '/x', { body: words() })).toMatchObject({ status: 405 });
    expect(await call('GET', '/%E0%A4%A')).toMatchObject({ status: 404 });
    expect(await call('GET', '/a/b')).toMatchObject({ status: 404 });
  });

  it('refuses a body that is too big', async () => {
    const huge = JSON.stringify({ ...words(), title: 'x'.repeat(300 * 1024) });
    const res = await call('POST', '', { body: huge });
    expect(res).toMatchObject({ status: 413, body: { error: 'TOO_LARGE' } });
  });

  it('leaves other paths to the rest of the server', async () => {
    const res = await fetch(url.replace('/api/packs', '/api/packsX'));
    expect(res.status).toBe(418);
  });

  it('logs ids and counts, never titles, items or tokens', async () => {
    const { pack, token } = await newOwnerWithPack();
    await call('PUT', `/${pack.id}`, { token, body: words('Секретное название') });
    await call('DELETE', `/${pack.id}`, { token });
    const entries = logLines.map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(entries.map((e) => e.msg)).toEqual(['pack created', 'pack updated', 'pack deleted']);
    expect(entries[0]).toMatchObject({ pack: pack.id, items: 5 });
    const all = logLines.join('');
    for (const secret of [token, 'Мои слова', 'Секретное название', 'Кот']) expect(all).not.toContain(secret);
  });

  it('shares a pack: the code shows the name and size, a copy goes to a new owner', async () => {
    const { pack, token } = await newOwnerWithPack();
    const { status, body } = await call('POST', `/${pack.id}/share`, { token });
    expect(status).toBe(200);
    const { code } = body as { code: string };

    // No token needed, and the words themselves are not in the answer.
    expect(await call('GET', `/shared/${code.toLowerCase()}`)).toMatchObject({
      status: 200,
      body: { shared: { title: 'Мои слова', type: 'words', itemCount: 5 } },
    });
    const copied = await call('POST', `/shared/${code}`);
    expect(copied.status).toBe(201);
    const copy = copied.body as unknown as PackResponse;
    expect(copy.pack.id).not.toBe(pack.id);
    expect(copy.pack.items).toEqual(pack.items);
    expect(copy.ownerToken).toBeTruthy();
    expect(JSON.stringify(copied.body)).not.toContain(token);

    // Someone else can't turn the code off; the owner can.
    expect((await call('DELETE', `/${pack.id}/share`, { token: copy.ownerToken })).status).toBe(404);
    expect((await call('DELETE', `/${pack.id}/share`)).status).toBe(404);
    expect((await call('DELETE', `/${pack.id}/share`, { token })).status).toBe(204);
    expect((await call('GET', `/shared/${code}`)).status).toBe(404);
    expect(logLines.join('')).not.toContain(code);
  });

  it('answers 404 and 405 around the share addresses', async () => {
    const { pack, token } = await newOwnerWithPack();
    expect((await call('POST', `/${pack.id}/share`)).status).toBe(404); // no token
    expect((await call('GET', `/${pack.id}/share`, { token })).status).toBe(405);
    expect((await call('PUT', '/shared/ABCD', { token, body: words() })).status).toBe(405);
    expect((await call('GET', '/shared/')).status).toBe(404);
    expect((await call('GET', '/shared/a/b')).status).toBe(404);
    expect((await call('GET', '/shared/%E0')).status).toBe(404);
  });
});

describe('/api/packs rate limit', () => {
  it(`allows ${PACK_LIMITS.changesPerIp} changes per ${PACK_LIMITS.changesWindowMinutes} minutes from one address`, async () => {
    let time = 0;
    const api = createPacksApi(
      createPackStore(openDatabase(':memory:'), []),
      silentLogger,
      createRateLimiter({ limit: 3, windowMs: 10 * 60_000, now: () => time }),
    );
    const server = createServer((req, res) => void api.handle(req, res));
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const url = `http://localhost:${(server.address() as AddressInfo).port}/api/packs`;
    const post = (ip: string) =>
      fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
        body: JSON.stringify(words()),
      });
    try {
      for (let i = 0; i < 3; i++) expect((await post('1.1.1.1')).status).toBe(201);
      time += 4 * 60_000 + 30_000; // the window started 4.5 minutes ago: 5.5 minutes left
      const limited = await post('1.1.1.1');
      expect(limited.status).toBe(429);
      expect(await limited.json()).toEqual({ error: 'RATE_LIMITED', retryAfter: 330 });
      expect(limited.headers.get('retry-after')).toBe('330');
      // Another address, reading, and a new window are fine.
      expect((await post('2.2.2.2')).status).toBe(201);
      expect((await fetch(url, { headers: { 'cf-connecting-ip': '1.1.1.1' } })).status).toBe(200);
      time += 6 * 60_000;
      expect((await post('1.1.1.1')).status).toBe(201);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('stops guessing codes from one address: only wrong ones count, and then even a right one waits', async () => {
    let time = 0;
    const packs = createPackStore(openDatabase(':memory:'), []);
    const created = packs.create('token-a', words());
    if (!created.ok) throw new Error(created.error);
    const code = packs.share('token-a', created.pack.id)!;
    const wrong = code === 'AAAA' ? 'BBBB' : 'AAAA';
    const api = createPacksApi(
      packs,
      silentLogger,
      undefined,
      createRateLimiter({ limit: 3, windowMs: 10 * 60_000, now: () => time }),
    );
    const server = createServer((req, res) => void api.handle(req, res));
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const url = `http://localhost:${(server.address() as AddressInfo).port}/api/packs/shared/`;
    const get = async (what: string, ip = '1.1.1.1', method = 'GET') =>
      (await fetch(url + what, { method, headers: { 'cf-connecting-ip': ip } })).status;
    try {
      for (let i = 0; i < 5; i++) expect(await get(code)).toBe(200);
      for (let i = 0; i < 3; i++) expect(await get(wrong)).toBe(404);
      expect(await get(wrong)).toBe(429);
      expect(await get(code)).toBe(429);
      expect(await get(code, '1.1.1.1', 'POST')).toBe(429);
      expect(await get(code, '2.2.2.2')).toBe(200);
      time += 10 * 60_000;
      expect(await get(code)).toBe(200);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
