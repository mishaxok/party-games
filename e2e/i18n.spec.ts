import { expect, type Browser } from '@playwright/test';
import { cspViolations, test } from './phones';

async function phone(browser: Browser, locale: string) {
  const context = await browser.newContext({ locale });
  return context.newPage();
}

test('every player reads their own language in the same room', async ({ browser }) => {
  const [en, uk, de] = await Promise.all(['en-US', 'uk-UA', 'de-DE'].map((l) => phone(browser, l)));

  // The phone's language is there from the first screen; one we don't have → Russian.
  await en!.goto('/spy');
  await expect(en!.getByRole('heading', { name: 'Spy' })).toBeVisible();
  await expect(en!.locator('html')).toHaveAttribute('lang', 'en');
  await en!.getByLabel('Your name').fill('Ann');
  await en!.getByRole('button', { name: 'Create a room' }).click();
  await expect(en!).toHaveURL(/\/spy\/[A-Z]{4}$/);

  await uk!.goto(en!.url());
  await uk!.getByLabel('Твоє ім’я').fill('Оля');
  await uk!.getByRole('button', { name: 'Увійти до кімнати' }).click();
  await de!.goto(en!.url());
  await de!.getByLabel('Твоё имя').fill('Макс');
  await de!.getByRole('button', { name: 'Войти в комнату' }).click();

  await expect(en!.getByText('Players (3/10)')).toBeVisible();
  await expect(uk!.getByText('Гравці (3/10)')).toBeVisible();
  await expect(uk!.getByText('Чекаємо, поки хост почне раунд')).toBeVisible();
  await expect(de!.getByText('Игроки (3/10)')).toBeVisible();

  // The built-in sets are translated, and follow a language changed in the room.
  await expect(en!.getByText('Unusual', { exact: true })).toBeVisible();
  await expect(uk!.getByText('Незвичне')).toBeVisible();
  await expect(de!.getByText('Необычное')).toBeVisible();
  await uk!.getByRole('button', { name: 'Налаштування сайту' }).click();
  await uk!.getByRole('radio', { name: 'English' }).click();
  await expect(uk!.getByText('Unusual')).toBeVisible();
  await uk!.getByRole('radio', { name: 'Українська' }).click();
  await expect(uk!.getByText('Незвичне')).toBeVisible();
  await uk!.getByRole('button', { name: 'Готово' }).click();

  await en!.getByRole('button', { name: 'Start the round' }).click();
  await expect(en!.getByText('To accuse someone you need 2 votes out of 3.')).toBeVisible();
  await expect(uk!.getByText('Щоб звинуватити, потрібно 2 голоси із 3.')).toBeVisible();
  await expect(de!.getByText('Чтобы обвинить, нужно 2 голоса из 3.')).toBeVisible();
  // No Cyrillic left on the English screen, the open card included, apart from the players' own names.
  await en!.getByRole('button', { name: /Your card/ }).hover();
  await en!.mouse.down();
  await expect(en!.locator('.reveal-content')).toBeVisible();
  const screen = (await en!.locator('main').innerText()).replaceAll('Оля', '').replaceAll('Макс', '');
  expect(screen).not.toMatch(/\p{Script=Cyrillic}/u);
});

test('"Кто из нас?": the questions are in the language of the host, the buttons in one’s own', async ({ browser }) => {
  const [uk, ru] = await Promise.all(['uk-UA', 'ru-RU'].map((l) => phone(browser, l)));
  await uk!.goto('/who');
  await uk!.getByLabel('Твоє ім’я').fill('Оля');
  await uk!.getByRole('button', { name: 'Створити кімнату' }).click();
  await expect(uk!).toHaveURL(/\/who\/[A-Z]{4}$/);
  await ru!.goto(uk!.url());
  await ru!.getByLabel('Твоё имя').fill('Макс');
  await ru!.getByRole('button', { name: 'Войти в комнату' }).click();

  const languages = uk!.getByRole('radiogroup', { name: 'Мова запитань' });
  await expect(languages.getByRole('radio', { name: 'Українська' })).toBeChecked();
  await expect(ru!.getByText('Язык вопросов: Українська')).toBeVisible();
  await languages.getByRole('radio', { name: 'Русский' }).click();
  await expect(ru!.getByText('Язык вопросов')).toBeHidden(); // it is the language of the site anyway
  await languages.getByRole('radio', { name: 'English' }).click();
  await expect(ru!.getByText('Язык вопросов: English')).toBeVisible();
  await languages.getByRole('radio', { name: 'Українська' }).click();

  await uk!.getByRole('radio', { name: 'Синхрон' }).click();
  await uk!.getByRole('button', { name: 'Поїхали!' }).click();
  await uk!.getByRole('button', { name: 'Далі' }).click();
  await expect(uk!.getByText(/з нас/).first()).toBeVisible(); // the first card is always a vote
  await expect(ru!.getByText(/з нас/).first()).toBeVisible();
  await expect(ru!.getByText('Вопрос 1 из 7')).toBeVisible();
});

test('the language is chosen in the settings: at once, on every page, after a reload', async ({ page }) => {
  await page.goto('/spy');
  await page.getByRole('button', { name: 'Настройки сайта' }).click();
  await page.getByRole('radio', { name: 'English' }).click();
  await expect(page.getByRole('dialog', { name: 'Site settings' })).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'Create a room' })).toBeVisible();
  await expect(page).toHaveTitle('Spy');

  // Server and form errors speak it too.
  await page.getByLabel('Your name').fill('Ann');
  await page.getByLabel('Room code').fill('AAAA');
  await page.getByRole('button', { name: 'Join the room' }).click();
  await expect(page.getByText('Room not found — check the code')).toBeVisible();

  await page.goto('/packs');
  await expect(page).toHaveTitle('My packs');
  await page.getByRole('button', { name: 'New pack' }).click();
  await page.getByRole('radio', { name: 'Words' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Write a name')).toBeVisible();

  await page.goto('/spy/AAAA/stats');
  await expect(page.getByText('No group has the code AAAA')).toBeVisible();

  // Reset: the phone's language again.
  await page.getByRole('button', { name: 'Site settings' }).click();
  await page.getByRole('button', { name: 'Reset settings' }).click();
  await expect(page.getByRole('dialog', { name: 'Настройки сайта' })).toBeVisible();
  expect(cspViolations).toEqual([]);
});
