import { expect, type Page } from '@playwright/test';
import { gatherInRoom, openPhone, peekCards, playerRow, test, type Phone, type SeenCard } from './phones';

// What happens around a round: the host leaves, the wrong player is accused, another round, the lobby.

const NAMES = ['Миша', 'Аня', 'Олег', 'Ира'];

const endRound = (page: Page) => page.getByRole('button', { name: 'Закончить раунд без решения' });
const isHostOn = (page: Page, name: string) => playerRow(page, name).getByTitle('Хост', { exact: true });

/** The game picks the spy at random: plays rounds until it is somebody else than `phone`. */
async function startWithoutSpy(phones: Phone[], phone: Phone): Promise<Map<string, SeenCard>> {
  const host = phones[0]!.page;
  await host.getByRole('button', { name: 'Начать раунд' }).click();
  for (;;) {
    const cards = await peekCards(phones);
    if (!cards.get(phone.name)!.isSpy) return cards;
    await endRound(host).click();
    await host.getByRole('button', { name: 'Ещё раунд' }).click();
    for (const { page } of phones) await expect(page.getByRole('button', { name: /Твоя карточка/ })).toBeVisible();
  }
}

test('the host leaves in the middle of a round: the next player leads it on', async ({ browser }) => {
  const phones = await Promise.all(NAMES.map((name) => openPhone(browser, name)));
  const [host, next, ...others] = phones;
  await gatherInRoom(phones);
  // If the spy leaves, the round is over; so here the host must be a civilian.
  const cards = await startWithoutSpy(phones, host!);
  await expect(isHostOn(next!.page, 'Миша')).toBeVisible();
  await expect(endRound(next!.page)).toHaveCount(0);

  await host!.page.getByRole('button', { name: 'Выйти из комнаты' }).click();
  await expect(host!.page.getByRole('button', { name: 'Создать комнату' })).toBeVisible();

  const left = [next!, ...others];
  for (const { page } of left) {
    await expect(playerRow(page, 'Миша')).toHaveCount(0);
    await expect(isHostOn(page, 'Аня')).toBeVisible();
    // Fewer players, fewer votes needed: it was 3 of 4.
    await expect(page.getByText('Чтобы обвинить, нужно 2 голоса из 3.', { exact: false })).toBeVisible();
  }
  // The same round with the same cards; only the new host may end it.
  expect(await peekCards(left)).toEqual(new Map([...cards].filter(([name]) => name !== 'Миша')));
  for (const { page } of others) await expect(endRound(page)).toHaveCount(0);
  await endRound(next!.page).click();
  for (const { page } of left) await expect(page.getByText('Шпион победил')).toBeVisible();
});

test('a civilian is accused, then another round, then the lobby with the same settings', async ({ browser }) => {
  const phones = await Promise.all(NAMES.map((name) => openPhone(browser, name)));
  const [host, ...guests] = phones;
  await gatherInRoom(phones);
  const sixMinutes = host!.page.getByRole('radio', { name: '6 мин' });
  await sixMinutes.click();
  await expect(sixMinutes).toBeChecked();
  await host!.page.getByRole('button', { name: 'Начать раунд' }).click();

  // Everybody else votes for one civilian: 3 of 4 is a majority, and it is wrong.
  const cards = await peekCards(phones);
  const spy = phones.find((phone) => cards.get(phone.name)!.isSpy)!;
  const accused = phones.find((phone) => phone !== spy)!;
  for (const { page } of phones.filter((phone) => phone !== accused)) {
    const row = playerRow(page, accused.name);
    await row.getByRole('button', { name: 'Шпион?' }).click();
    await expect(row.getByRole('button', { name: /Мой голос/ }).or(page.getByText('Шпион победил'))).toBeVisible();
  }
  for (const phone of phones) {
    await expect(phone.page.getByText('Шпион победил')).toBeVisible();
    await expect(phone.page.getByText(`Обвинили мирного игрока — ${accused.name}`)).toBeVisible();
    await expect(phone.page.locator('.result-facts')).toContainText(`Шпион: ${spy.name}`);
    await expect(phone.page.getByText(phone === spy ? 'Твоя команда победила!' : 'Твоя команда проиграла')).toBeVisible();
  }

  // Another round: only the host may start it, and nobody keeps an old vote.
  for (const { page } of guests) {
    await expect(page.getByRole('button', { name: 'Ещё раунд' })).toHaveCount(0);
    await expect(page.getByText('Ждём, пока хост начнёт новый раунд')).toBeVisible();
  }
  await host!.page.getByRole('button', { name: 'Ещё раунд' }).click();
  for (const { page } of phones) {
    await expect(page.getByText('Раунд 2', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Мой голос/ })).toHaveCount(0);
  }
  expect([...(await peekCards(phones)).values()].filter((card) => card.isSpy)).toHaveLength(1);

  // Back to the lobby, all together, with the settings as they were.
  await endRound(host!.page).click();
  await host!.page.getByRole('button', { name: 'В лобби — сменить настройки' }).click();
  for (const { page } of phones) {
    await expect(page.getByRole('button', { name: 'Поделиться ссылкой' })).toBeVisible();
    await expect(page.getByText('Игроки (4/10)')).toBeVisible();
  }
  await expect(sixMinutes).toBeChecked();
  for (const { page } of guests) await expect(page.getByText('Раунд: 6 мин')).toBeVisible();
  await expect(host!.page.getByRole('button', { name: 'Начать новый раунд' })).toBeEnabled();
});
