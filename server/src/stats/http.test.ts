import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { companyStatsPath, MIN_SAMPLE, whoStatsPath, type CompanyStatsResponse } from '@party/shared';
import { createApp } from '../app.js';
import { createCompanyStore } from '../companies/store.js';
import { openDatabase } from '../db/database.js';
import { newOwnerToken } from '../owner.js';
import { testCatalog } from '../games/spy/catalog.fixture.js';
import type { RoundRecord } from './record.js';
import { createStatsStore, type StatsStore } from './store.js';

const round: RoundRecord = {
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
};

describe('GET /api/companies/:code/stats', () => {
  let app: ReturnType<typeof createApp>;
  let base: string;
  let stats: StatsStore;

  beforeEach(async () => {
    const db = openDatabase(':memory:');
    createCompanyStore(db).create(newOwnerToken(), 'ABCD', 'Пятничные');
    createCompanyStore(db).create(newOwnerToken(), 'EMPT', 'Новенькие');
    stats = createStatsStore(db);
    stats.saveRound(round);
    const station = { ru: 'Вокзал', uk: 'Вокзал', en: 'Railway station' };
    const sets = [{ id: 'city', name: 'Город', locations: [{ name: station, roles: ['R1'], category: 'Город' }] }];
    app = createApp({ db, spyCatalog: { ...testCatalog, sets } });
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

  it('names the built-in locations and words in the language asked for', async () => {
    // Rankings start from MIN_SAMPLE rounds of an item.
    for (let i = 1; i < MIN_SAMPLE; i++) stats.saveRound(round);
    const items = async (path: string) => ((await (await fetch(base + path)).json()) as CompanyStatsResponse).stats.items;
    expect(await items(companyStatsPath('ABCD', 'en'))).toMatchObject([{ item: 'Railway station', rounds: 3 }]);
    expect(await items(companyStatsPath('ABCD'))).toMatchObject([{ item: 'Вокзал' }]);
    expect(await items(`${companyStatsPath('ABCD')}?lang=xx`)).toMatchObject([{ item: 'Вокзал' }]);
  });

  it('a company without rounds: zeros, for the empty page', async () => {
    const body = (await (await fetch(base + companyStatsPath('EMPT'))).json()) as CompanyStatsResponse;
    expect(body.stats).toMatchObject({ rounds: 0, spyWinRate: null, spies: [], asked: [] });
  });

  it('404 for a code that is not a company, or not a code at all', async () => {
    for (const code of ['ZZZZ', 'abcd', 'AB', "A'; DROP TABLE rounds; --"]) {
      for (const path of [companyStatsPath(code), whoStatsPath(code)]) {
        const res = await fetch(base + path);
        expect(res.status, path).toBe(404);
        expect(await res.json()).toEqual({ error: 'NOT_FOUND' });
      }
    }
  });

  it('"Кто из нас?" has statistics of its own', async () => {
    const res = await fetch(base + whoStatsPath('ABCD'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ company: { code: 'ABCD', name: 'Пятничные' }, stats: { trips: 0, players: [], knowing: [] } });
  });

  it('only reads', async () => {
    const res = await fetch(base + companyStatsPath('ABCD'), { method: 'DELETE' });
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toBe('GET');
  });
});
