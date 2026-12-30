import { expect, type Page } from '@playwright/test';
import { openPhone, test, typeName } from './phones';

// The home page: into a room by its code, back to one's room, to a game.

test.describe.configure({ mode: 'parallel' });

const game = (page: Page, name: string) => page.getByRole('link', { name, exact: true });
const codeField = (page: Page) => page.getByLabel('Код комнаты');

/** From the home page through a game's card into a new room; its code. */
async function createRoom(page: Page, name: string, title: string, path: string) {
  await page.goto('/');
  await game(page, title).click();
  await typeName(page, name);
  await page.getByRole('button', { name: 'Создать комнату' }).click();
  await expect(page).toHaveURL(new RegExp(`${path}/[A-Z]{4}$`));
  return page.url().slice(-4);
}

test('a friend comes in by the code, whatever game the room plays', async ({ browser }) => {
  const [host, friend] = await Promise.all(['Миша', 'Аня'].map((name) => openPhone(browser, name)));
  const code = await createRoom(host!.page, 'Миша', 'Кто из нас?', '/who');

  await friend!.page.goto('/');
  await codeField(friend!.page).fill(` ${code.toLowerCase()} `);
  await friend!.page.getByRole('button', { name: 'Войти' }).click();
  await typeName(friend!.page, 'Аня');
  await friend!.page.getByRole('button', { name: 'Войти в комнату' }).click();
  await expect(friend!.page).toHaveURL(`/who/${code}`);
  await expect(host!.page.locator('.players').getByText('Аня')).toBeVisible();
});

test('the tab was closed: the home page leads back to the same place', async ({ browser }) => {
  const { page } = await openPhone(browser, 'Миша');
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Вернуться' })).toBeHidden();
  const code = await createRoom(page, 'Миша', 'Шпион', '/spy');

  const again = await page.context().newPage();
  await page.close();
  await again.goto('/');
  await expect(again.getByText(`Ты в комнате ${code}`)).toBeVisible();
  await again.getByRole('link', { name: 'Вернуться' }).click();
  await expect(again).toHaveURL(`/spy/${code}`);
  await expect(again.locator('.players').getByRole('listitem')).toHaveCount(1);
  await expect(again.locator('.players').getByText('Миша')).toBeVisible();
});

test('a code that cannot be one is stopped here, an unknown one by the server', async ({ page }) => {
  await page.goto('/');
  await codeField(page).fill('АВС');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByRole('alert')).toContainText('4 латинские буквы');
  await expect(page).toHaveURL('/');

  await codeField(page).fill('zzzz');
  await expect(page.getByRole('alert')).toBeHidden();
  await codeField(page).press('Enter');
  await typeName(page, 'Миша');
  await page.getByRole('button', { name: 'Войти в комнату' }).click();
  await expect(page.getByText('Комната не найдена', { exact: false })).toBeVisible();
});

for (const width of [390, 1280]) {
  test(`fits a screen ${width} px wide, the code within reach`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    await expect(page).toHaveTitle('Игры для компании');
    await expect(page.getByRole('button', { name: 'Войти' })).toBeInViewport({ ratio: 1 });
    await expect(game(page, 'Шпион')).toBeVisible();
    await expect(game(page, 'Кто из нас?')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Как играть' })).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

/** Which way the spy's card is turned: the transform of a card lying still is "none". */
const spyCard = (page: Page) => page.locator('.spy-turn');

test('holding the card of "Spy" opens it and stays here, a tap goes to the game', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); // no nudging: the card stays under the pointer
  await page.goto('/');
  await expect(spyCard(page)).toHaveCSS('transform', 'none');
  await page.locator('.scene-spy').hover();
  await page.mouse.down();
  await expect(spyCard(page)).not.toHaveCSS('transform', 'none');
  await page.mouse.up();
  await expect(spyCard(page)).toHaveCSS('transform', 'none');
  await expect(page).toHaveURL('/');

  // Let go outside the scene: still not a tap.
  await page.mouse.down();
  await expect(spyCard(page)).not.toHaveCSS('transform', 'none');
  await page.getByText('Вычислите, кто блефует').hover();
  await page.mouse.up();
  await expect(spyCard(page)).toHaveCSS('transform', 'none');
  await expect(page).toHaveURL('/');

  await page.locator('.scene-spy').tap();
  await expect(page).toHaveURL('/spy');
});

test('the games are side by side on a computer, one under another on a phone', async ({ page }) => {
  const boxes = () => Promise.all(['Шпион', 'Кто из нас?'].map(async (name) => (await game(page, name).boundingBox())!));
  await page.goto('/');
  const [upper, lower] = await boxes();
  expect(lower!.y).toBeGreaterThan(upper!.y + upper!.height);

  await page.setViewportSize({ width: 1280, height: 844 });
  const [left, right] = await boxes();
  expect(right!.y).toBe(left!.y);
  expect(right!.x).toBeGreaterThan(left!.x + left!.width);
});

test('every game and the packs lead back to the home page, a room does not', async ({ browser }) => {
  const { page } = await openPhone(browser, 'Миша');
  const back = page.getByRole('link', { name: 'Все игры' });
  for (const path of ['/spy', '/who', '/packs']) {
    await page.goto(path);
    await back.click();
    await expect(page).toHaveURL('/');
  }
  await createRoom(page, 'Миша', 'Шпион', '/spy');
  await expect(page.locator('.players')).toBeVisible();
  await expect(back).toBeHidden(); // nobody leaves by accident
});

test('an address the site does not know leads to the home page', async ({ page }) => {
  await page.goto('/who/ABCD/what');
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { name: 'Игры для компании' })).toBeVisible();
});
