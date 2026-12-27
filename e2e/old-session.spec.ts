import { expect, type Page } from '@playwright/test';
import { gatherInRoom, openPhone, peekCard, playerRow, test } from './phones';

// The site used to remember the player's place under another key. A phone that saved it then and
// opens the updated site must come back to the same place, not to the first screen.

const saved = (page: Page) =>
  page.evaluate(() => ({ old: localStorage.getItem('spy:session'), now: localStorage.getItem('party:session') }));

test('a place saved before the update: back in the same round with the same card', async ({ browser }) => {
  const phones = await Promise.all(['Миша', 'Аня', 'Олег'].map((name) => openPhone(browser, name)));
  const [host, guest] = phones;
  await gatherInRoom(phones);
  await host!.page.getByRole('button', { name: 'Начать раунд' }).click();
  const card = await peekCard(guest!.page);

  // As the version before the update left it.
  await guest!.page.evaluate(() => {
    localStorage.setItem('spy:session', localStorage.getItem('party:session')!);
    localStorage.removeItem('party:session');
  });
  // Even from the game's own page, without the code in the address.
  await guest!.page.goto('/spy');

  await expect(guest!.page.getByText('Раунд 1')).toBeVisible();
  await expect(guest!.page).toHaveURL(host!.page.url());
  expect(await peekCard(guest!.page)).toEqual(card);
  await expect(playerRow(host!.page, 'Аня')).toHaveCount(1);
  const { old, now } = await saved(guest!.page);
  expect(old).toBeNull();
  expect(now).toContain(host!.page.url().slice(-4));

  // Having left, the phone remembers neither.
  await guest!.page.getByRole('button', { name: 'Выйти из комнаты' }).click();
  await expect(guest!.page.getByRole('button', { name: 'Создать комнату' })).toBeVisible();
  expect(await saved(guest!.page)).toEqual({ old: null, now: null });
});
