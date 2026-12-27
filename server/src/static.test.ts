import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { openDatabase } from './db/database.js';
import { SECURITY_HEADERS } from './securityHeaders.js';
import { testCatalog } from './games/spy/catalog.fixture.js';
import { cacheControlFor, isAppRoute } from './static.js';

describe('static files', () => {
  let dir: string;
  let app: ReturnType<typeof createApp>;
  let baseUrl: string;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'party-static-'));
    await mkdir(path.join(dir, 'assets'));
    await writeFile(path.join(dir, 'index.html'), '<!doctype html><title>app</title>');
    await writeFile(path.join(dir, 'assets', 'main-abc123.js'), 'console.log(1)');

    app = createApp({ db: openDatabase(':memory:'), spyCatalog: testCatalog, staticDir: dir });
    await new Promise<void>((resolve) => app.httpServer.listen(0, resolve));
    const { port } = app.httpServer.address() as AddressInfo;
    baseUrl = `http://localhost:${port}`;
  });

  afterAll(async () => {
    await app.io.close();
    await rm(dir, { recursive: true, force: true });
  });

  it('redirects the site root to /spy', async () => {
    const res = await fetch(`${baseUrl}/`, { redirect: 'manual' });
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/spy');
  });

  it.each(['/spy', '/spy/', '/spy/ABCD', '/who', '/who/ABCD'])('serves the app for %s', async (route) => {
    const res = await fetch(`${baseUrl}${route}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(await res.text()).toContain('<title>app</title>');
  });

  it('serves assets with the right content type', async () => {
    const res = await fetch(`${baseUrl}/assets/main-abc123.js`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/javascript');
  });

  it.each(['/assets/missing.js', '/nope', '/spyware', '/whom', '/who/content.ru.json'])('returns 404 for %s', async (route) => {
    expect((await fetch(`${baseUrl}${route}`)).status).toBe(404);
  });

  it.each(['/spy', '/spy/ABCD/stats', '/packs', '/assets/main-abc123.js', '/', '/nope', '/health', '/api/packs'])(
    'sends the security headers with %s',
    async (route) => {
      const res = await fetch(`${baseUrl}${route}`, { redirect: 'manual' });
      for (const [name, value] of Object.entries(SECURITY_HEADERS)) expect(res.headers.get(name)).toBe(value);
    },
  );

  it('allows only our own scripts and no embedding', () => {
    const csp = SECURITY_HEADERS['Content-Security-Policy'];
    expect(csp).toContain("script-src 'self';");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toMatch(/unsafe|\*|data:|https?:/);
  });

  it('does not let encoded ../ escape the static folder', async () => {
    const res = await fetch(`${baseUrl}/%2e%2e%2fpackage.json`);
    expect(res.status).toBe(404);
  });
});

describe('isAppRoute', () => {
  it('matches only /spy and its sub-paths', () => {
    expect(isAppRoute('/spy')).toBe(true);
    expect(isAppRoute('/spy/ABCD')).toBe(true);
    expect(isAppRoute('/spyware')).toBe(false);
    expect(isAppRoute('/packs')).toBe(true);
    expect(isAppRoute('/packsX')).toBe(false);
    expect(isAppRoute('/')).toBe(false);
  });
});

describe('cacheControlFor', () => {
  it('caches hashed assets for a year', () => {
    expect(cacheControlFor('/assets/index-D51oget_.js')).toBe('public, max-age=31536000, immutable');
  });
  it('makes the browser re-check everything else', () => {
    expect(cacheControlFor('/index.html')).toBe('no-cache');
  });
});
