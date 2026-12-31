import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { io as connect } from 'socket.io-client';
import { ROOMS_NAMESPACE } from '@party/shared';
import { createApp } from './app.js';
import { openDatabase } from './db/database.js';
import { testCatalog } from './games/spy/catalog.fixture.js';

describe('server app', () => {
  let app: ReturnType<typeof createApp>;
  let baseUrl: string;

  beforeEach(async () => {
    app = createApp({ db: openDatabase(':memory:'), spyCatalog: testCatalog });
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

  it('serves the packs API at /api/packs', async () => {
    const res = await fetch(`${baseUrl}/api/packs`);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ packs: [] });
  });

  it('serves the photos at /api/photos, only to players', async () => {
    const res = await fetch(`${baseUrl}/api/photos/some-id`);
    expect(res.status).toBe(401);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ error: 'UNAUTHORIZED' });
  });

  it('GET /health returns ok and the database state', async () => {
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, db: true });
  });

  it('an HTTP handler that throws answers 500 and is counted in the metrics', async () => {
    const broken = createApp({
      db: openDatabase(':memory:'),
      spyCatalog: testCatalog,
      companies: {
        get: () => {
          throw new Error('database is locked');
        },
        create: () => ({ ok: false, error: 'CODE_TAKEN' }),
        remove: () => false,
        saveSettings: () => {},
        settingsOf: () => null,
        saveMemory: () => {},
        memoryOf: () => null,
      },
    });
    await new Promise<void>((resolve) => broken.httpServer.listen(0, resolve));
    try {
      const { port } = broken.httpServer.address() as AddressInfo;
      expect((await fetch(`http://localhost:${port}/api/companies/ABCD/stats`)).status).toBe(500);
      expect(broken.metrics.render({ rooms: 0, playersOnline: 0, roundsInProgress: 0 })).toContain(
        'party_errors_total{kind="http_handler"} 1\n',
      );
    } finally {
      await broken.io.close();
    }
  });

  it('GET /health answers 503 when the database is gone', async () => {
    const db = openDatabase(':memory:');
    const broken = createApp({ db, spyCatalog: testCatalog });
    await new Promise<void>((resolve) => broken.httpServer.listen(0, resolve));
    const { port } = broken.httpServer.address() as AddressInfo;
    db.close();
    try {
      const res = await fetch(`http://localhost:${port}/health`);
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ ok: false, db: false });
    } finally {
      await broken.io.close();
    }
  });

  it('GET /health is public: it says nothing about rooms, even when there are some', async () => {
    const client = connect(`${baseUrl}${ROOMS_NAMESPACE}`, { transports: ['websocket'] });
    try {
      await client.emitWithAck('room:create', { name: 'Host', game: 'spy' });
      const res = await fetch(`${baseUrl}/health`);
      expect(await res.json()).toEqual({ ok: true, db: true });
    } finally {
      client.disconnect();
    }
  });
});
