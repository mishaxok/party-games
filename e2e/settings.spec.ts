import { expect, type Page } from '@playwright/test';
import { openPhone, test, typeName } from './phones';

const background = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);

test('the New Year theme: applies at once, stays on every page and after a reload, resets', async ({ page }) => {
  await page.goto('/spy');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'violet');

  await page.getByRole('button', { name: 'Настройки сайта' }).click();
  await page.getByRole('radio', { name: 'Новогодняя' }).click();
  await page.getByRole('radio', { name: 'Тёмный' }).click();
  await expect(html).toHaveAttribute('data-theme', 'newyear');
  expect(await background(page)).toBe('rgb(15, 31, 24)');
  await page.getByRole('button', { name: 'Готово' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();

  await page.goto('/packs');
  await expect(page.getByRole('heading', { name: 'Мои паки' })).toBeVisible();
  expect(await background(page)).toBe('rgb(15, 31, 24)');

  // Reset: back to violet and the phone's own light or dark.
  await page.getByRole('button', { name: 'Настройки сайта' }).click();
  await expect(page.getByRole('radio', { name: 'Новогодняя' })).toBeChecked();
  await page.getByRole('button', { name: 'Сбросить настройки' }).click();
  await expect(html).toHaveAttribute('data-theme', 'violet');
  await expect(html).toHaveAttribute('data-scheme', 'light');
  await expect(page.getByRole('button', { name: 'Сбросить настройки' })).toBeDisabled();
});

test('a saved theme is there before the app itself has loaded', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('party:settings', '{"theme":"newyear","scheme":"light"}'));
  await page.route('**/assets/*.js', (route) => route.abort());
  await page.goto('/spy');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'newyear');
  await expect(page.locator('#root')).toBeEmpty();
});

test('the background follows the phone until one is chosen', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/spy');
  await expect(page.getByRole('heading', { name: 'Шпион' })).toBeVisible();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'dark');
});

test('the settings are personal: another player in the room keeps their colours', async ({ browser }) => {
  const [host, guest] = await Promise.all(['Миша', 'Аня'].map((name) => openPhone(browser, name)));
  await host!.page.goto('/spy');
  await typeName(host!.page, 'Миша');
  await host!.page.getByRole('button', { name: 'Создать комнату' }).click();
  await expect(host!.page).toHaveURL(/\/spy\/[A-Z]{4}$/);
  await guest!.page.goto(host!.page.url());
  await typeName(guest!.page, 'Аня');
  await guest!.page.getByRole('button', { name: 'Войти в комнату' }).click();
  await expect(guest!.page.getByText('Игроки (2/10)')).toBeVisible();

  await host!.page.getByRole('button', { name: 'Настройки сайта' }).click();
  await host!.page.getByRole('radio', { name: 'Новогодняя' }).click();
  await expect(host!.page.locator('html')).toHaveAttribute('data-theme', 'newyear');
  await expect(guest!.page.locator('html')).toHaveAttribute('data-theme', 'violet');
});

test('a font is downloaded only when chosen; the text grows; both stay after a reload', async ({ page }) => {
  const fonts: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'font') fonts.push(new URL(request.url()).pathname);
  });
  const html = page.locator('html');
  const rootSize = () => html.evaluate((e) => parseFloat(getComputedStyle(e).fontSize));

  await page.goto('/spy');
  await page.getByRole('button', { name: 'Настройки сайта' }).click();
  const normal = await rootSize();
  expect(fonts).toEqual([]);

  await page.getByRole('radio', { name: 'Рукописный' }).click();
  await page.getByRole('radio', { name: 'Огромный' }).click();
  await expect.poll(() => fonts.some((path) => path.includes('caveat-cyrillic'))).toBe(true);
  expect(fonts.every((path) => path.includes('caveat'))).toBe(true); // and no other font
  // The letters really come from it: the file was not blocked or broken.
  await expect.poll(() => page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').length)).toBeGreaterThan(0);
  expect(await rootSize()).toBeCloseTo(normal * 1.3);

  // After a reload they are there before the app starts, so nothing jumps.
  await page.route('**/assets/*.js', (route) => route.abort());
  await page.reload();
  await expect(html).toHaveAttribute('data-font', 'hand');
  await expect(html).toHaveAttribute('data-size', 'huge');
});

test('with the largest text nothing sticks out of a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const font of ['system', 'serif', 'round', 'hand', 'pixel']) {
    await page.goto('/spy');
    await page.evaluate((f) => localStorage.setItem('party:settings', JSON.stringify({ font: f, size: 'huge' })), font);
    await page.reload();
    await typeName(page, 'Миша');
    await page.getByRole('button', { name: 'Создать комнату' }).click();
    await expect(page.getByText('Наборы локаций')).toBeVisible();
    await page.getByRole('button', { name: 'Настройки сайта' }).click();
    await page.evaluate(() => document.fonts.ready);
    const wide = await page.evaluate(() =>
      [...document.querySelectorAll('button, .setting, .sheet-body')]
        .filter((e) => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth + 1)
        .map((e) => e.textContent),
    );
    expect(wide, font).toEqual([]);
    await page.getByRole('button', { name: 'Готово' }).click();
    await page.getByRole('button', { name: 'Выйти из комнаты' }).click();
  }
});
