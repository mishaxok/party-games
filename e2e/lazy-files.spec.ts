import { expect, type Page } from '@playwright/test';
import { gatherInRoom, openPhone, peekCard, playerRow, test } from './phones';

// A game's screens, the packs and the statistics are files of their own. A deploy removes the old
// ones, and the phone may ask for one of them, or have no connection just then.

const FAILED = 'Не получилось загрузить страницу';
const SCREENS = '**/assets/screens-*.js';

/** How many times the page has been opened since now. */
function countLoads(page: Page) {
  const count = { loads: 0 };
  page.on('domcontentloaded', () => count.loads++);
  return count;
}

const gone = (page: Page, file: string, times?: number) =>
  page.route(file, (route) => route.fulfill({ status: 404, body: 'Not found' }), { times });

test('the screens are gone after an update: the page reloads once, back to the round', async ({ browser }) => {
  const phones = await Promise.all(['Миша', 'Аня', 'Олег'].map((name) => openPhone(browser, name)));
  const [host, guest] = phones;
  await gatherInRoom(phones);
  await host!.page.getByRole('button', { name: 'Начать раунд' }).click();
  const card = await peekCard(guest!.page);

  // Only the reloaded page (the third request: the second one is another try) finds the file.
  await gone(guest!.page, SCREENS, 2);
  const count = countLoads(guest!.page);
  await guest!.page.goto(guest!.page.url());

  await expect(guest!.page.getByText('Раунд 1')).toBeVisible();
  expect(await peekCard(guest!.page)).toEqual(card);
  expect(count.loads).toBe(2);
  await expect(playerRow(host!.page, 'Аня')).toHaveCount(1);
});

test('the screens cannot be had at all: one reload, then a message with a button', async ({ page }) => {
  await gone(page, SCREENS);
  const count = countLoads(page);
  await page.goto('/spy');
  await expect(page.getByText(FAILED)).toBeVisible();
  await page.waitForTimeout(1500); // it stays like that
  expect(count.loads).toBe(2);

  await page.unroute(SCREENS);
  await page.getByRole('button', { name: 'Обновить' }).click();
  await expect(page.getByRole('button', { name: 'Создать комнату' })).toBeVisible();
  await expect(page.getByText(FAILED)).toBeHidden();
});

test('no connection: the page waits for it and does not reload', async ({ page }) => {
  let asked = 0;
  await page.route(SCREENS, (route) => (asked++, route.abort('internetdisconnected')));
  await page.route('**/health', (route) => route.abort('internetdisconnected'));
  const count = countLoads(page);
  await page.goto('/spy');
  await expect.poll(() => asked, { timeout: 10_000 }).toBeGreaterThan(1);
  await expect(page.getByText(FAILED)).toBeHidden();

  await page.unrouteAll();
  // The rules are among the screens: they open as soon as the file has come.
  await page.getByRole('button', { name: 'Как играть' }).click();
  await expect(page.getByRole('dialog', { name: 'Как играть' })).toBeVisible();
  expect(count.loads).toBe(1);
});

test('the packs page, too, reloads when its file is gone', async ({ page }) => {
  await gone(page, '**/assets/PacksApp-*.js', 2);
  const count = countLoads(page);
  await page.goto('/packs');
  await expect(page.getByRole('heading', { name: 'Мои паки' })).toBeVisible();
  expect(count.loads).toBe(2);
});
