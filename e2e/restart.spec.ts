import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type Page } from '@playwright/test';
import { openPhone, skipRules, test, typeName } from './phones';

// A deploy restarts the server, and every room in memory is gone. This test needs a server of its
// own to stop and start again (the shared one from playwright.config.ts serves the other tests),
// with its database in a file, as in production: the company must outlive the restart.
const PORT = 3210;
const BASE = `http://localhost:${PORT}`;

let dataDir = '';
let server: ChildProcess | null = null;

async function startServer() {
  server = spawn(process.execPath, ['server/dist/index.js'], {
    env: {
      ...process.env,
      PORT: String(PORT),
      INTERNAL_PORT: String(PORT + 1),
      DB_PATH: path.join(dataDir, 'party.db'),
      LOG_LEVEL: 'warn',
    },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  await expect
    .poll(async () => (await fetch(`${BASE}/health`).catch(() => null))?.status, { timeout: 15_000 })
    .toBe(200);
}

/** SIGTERM, as `docker stop` sends it: the server warns the phones, then exits. */
async function stopServer() {
  const running = server;
  if (!running || running.exitCode !== null) return;
  const exited = new Promise((resolve) => running.once('exit', resolve));
  running.kill('SIGTERM');
  await exited;
}

test.beforeAll(async () => {
  dataDir = mkdtempSync(path.join(tmpdir(), 'party-e2e-restart-'));
  await startServer();
});

test.afterAll(async () => {
  await stopServer();
  rmSync(dataDir, { recursive: true, force: true });
});

const inLobby = (page: Page) => page.getByRole('button', { name: 'Поделиться ссылкой' });
const isHostOn = (page: Page) => page.getByRole('button', { name: /Начать.*раунд/ });

test("after a restart, the phones of a company's room come back in by themselves", async ({ browser }) => {
  const [misha, anya] = await Promise.all(['Миша', 'Аня'].map((name) => openPhone(browser, name)));

  await misha!.page.goto(`${BASE}/spy`);
  await skipRules(misha!.page);
  await typeName(misha!.page, 'Миша');
  await misha!.page.getByRole('button', { name: 'Создать комнату' }).click();
  await expect(misha!.page).toHaveURL(/\/spy\/[A-Z]{4}$/);
  const link = misha!.page.url();

  await anya!.page.goto(link);
  await skipRules(anya!.page);
  await typeName(anya!.page, 'Аня');
  await anya!.page.getByRole('button', { name: 'Войти в комнату' }).click();
  await expect(inLobby(anya!.page)).toBeVisible();

  const company = misha!.page.getByRole('region', { name: 'Компания' });
  await company.getByRole('button', { name: 'Закрепить комнату' }).click();
  await company.getByLabel('Название компании').fill('Пятничные');
  await company.getByRole('button', { name: 'Закрепить', exact: true }).click();
  await expect(anya!.page.getByText('🏠 Пятничные')).toBeVisible();

  // The deploy: the phones are told, the server stops, a new one starts.
  await stopServer();
  for (const phone of [misha!, anya!]) {
    await expect(phone.page.getByText('Сервер обновляется — через минуту можно будет играть снова ⏳')).toBeVisible();
  }
  await startServer();

  // Nobody types anything: both phones are back in the company's lobby, Misha (the owner) leads it.
  for (const phone of [misha!, anya!]) {
    await expect(phone.page.getByText('🏠 Пятничные')).toBeVisible({ timeout: 15_000 });
    await expect(inLobby(phone.page)).toBeVisible();
    await expect(phone.page.getByText('Комната закрылась', { exact: false })).toHaveCount(0);
    await expect(phone.page).toHaveURL(link);
  }
  await expect(isHostOn(misha!.page)).toBeVisible();
  await expect(isHostOn(anya!.page)).toHaveCount(0);
  // Both are in the room again (in the order their phones reconnected).
  for (const name of ['Миша', 'Аня']) {
    await expect(misha!.page.getByRole('listitem').filter({ hasText: name })).toHaveCount(1);
  }
});
