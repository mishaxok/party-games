import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { io as connect } from 'socket.io-client';
import { SPY_NAMESPACE } from '@party/shared';
import { createApp } from './app.js';
import { openDatabase } from './db/database.js';
import { testCatalog } from './spy/catalog.fixture.js';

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

  it('GET /health returns ok, the database state and the number of rooms', async () => {
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, db: true, rooms: 0 });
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
      expect(await res.json()).toEqual({ ok: false, db: false, rooms: 0 });
    } finally {
      await broken.io.close();
    }
  });

  it('GET /health counts open rooms (deploy waits for zero)', async () => {
    const client = connect(`${baseUrl}${SPY_NAMESPACE}`, { transports: ['websocket'] });
    try {
      await client.emitWithAck('room:create', { name: 'Host' });
      const res = await fetch(`${baseUrl}/health`);
      expect(await res.json()).toEqual({ ok: true, db: true, rooms: 1 });
    } finally {
      client.disconnect();
    }
  });
});
