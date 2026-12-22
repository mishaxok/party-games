import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { companyStatsPath, type CompanyStatsResponse } from '@party/shared';
import { createApp } from '../app.js';
import { createCompanyStore } from '../companies/store.js';
import { openDatabase } from '../db/database.js';
import { newOwnerToken } from '../owner.js';
import { testCatalog } from '../spy/catalog.fixture.js';
import { createStatsStore } from './store.js';

describe('GET /api/companies/:code/stats', () => {
  let app: ReturnType<typeof createApp>;
  let base: string;

  beforeEach(async () => {
    const db = openDatabase(':memory:');
    createCompanyStore(db).create(newOwnerToken(), 'ABCD', 'Пятничные');
    createCompanyStore(db).create(newOwnerToken(), 'EMPT', 'Новенькие');
    createStatsStore(db).saveRound({
      companyCode: 'ABCD',
      mode: 'locations',
      difficulty: 'normal',
      online: false,
      item: 'Вокзал',
      category: 'Город',
      spyName: 'Олег',
      startedAt: '2026-12-22T20:00:00.000Z',
      endedAt: '2026-12-22T20:06:00.000Z',
      durationMs: 360_000,
      winner: 'civilians',
      outcome: 'spy-caught',
      spyGuess: null,
      packs: [{ id: 'city', title: 'Город' }],
      players: ['Миша', 'Аня', 'Олег'].map((name) => ({ name, role: null })),
      votes: [{ voterName: 'Миша', suspectName: 'Олег' }],
      turns: [{ askerName: 'Миша', targetName: 'Аня', atMs: 1000 }],
    });
    app = createApp({ db, spyCatalog: testCatalog });
    await new Promise<void>((resolve) => app.httpServer.listen(0, resolve));
    base = `http://localhost:${(app.httpServer.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    await app.io.close();
  });

  it("answers with the company's name and statistics, never cached", async () => {
    const res = await fetch(base + companyStatsPath('ABCD'));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = (await res.json()) as CompanyStatsResponse;
    expect(body.company).toEqual({ code: 'ABCD', name: 'Пятничные' });
    expect(body.stats).toMatchObject({ rounds: 1, spyWins: 0, spyWinRate: 0 });
    expect(body.stats.asked).toEqual([{ name: 'Аня', timesAsked: 1, share: 1 }]);
  });

  it('a company without rounds: zeros, for the empty page', async () => {
    const body = (await (await fetch(base + companyStatsPath('EMPT'))).json()) as CompanyStatsResponse;
    expect(body.stats).toMatchObject({ rounds: 0, spyWinRate: null, spies: [], asked: [] });
  });

  it('404 for a code that is not a company, or not a code at all', async () => {
    for (const code of ['ZZZZ', 'abcd', 'AB', "A'; DROP TABLE rounds; --"]) {
      const res = await fetch(base + companyStatsPath(code));
      expect(res.status, code).toBe(404);
      expect(await res.json()).toEqual({ error: 'NOT_FOUND' });
    }
  });

  it('only reads', async () => {
    const res = await fetch(base + companyStatsPath('ABCD'), { method: 'DELETE' });
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toBe('GET');
  });
});
