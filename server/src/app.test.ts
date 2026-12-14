import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { testCatalog } from './spy/catalog.fixture.js';

describe('server app', () => {
  let app: ReturnType<typeof createApp>;
  let baseUrl: string;

  beforeEach(async () => {
    app = createApp({ spyCatalog: testCatalog });
    // Port 0 = let the OS pick any free port, so tests never clash.
    await new Promise<void>((resolve) => app.httpServer.listen(0, resolve));
    const { port } = app.httpServer.address() as AddressInfo;
    baseUrl = `http://localhost:${port}`;
  });

  afterEach(async () => {
    await app.io.close();
  });

  it('returns 404 for unknown paths', async () => {
    const res = await fetch(`${baseUrl}/nope`);
    expect(res.status).toBe(404);
  });

  it('GET /health returns {"ok":true}', async () => {
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});
