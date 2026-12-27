import { expect, type Page } from '@playwright/test';
import { gatherInRoom, openPhone, peekCard, peekCards, playerRow, test, unreliableNetwork } from './phones';

// Phones get locked, reloaded and lose the network in the middle of a round: the player must come
// back to the same place, with the same card.

const NAMES = ['Миша', 'Аня', 'Олег', 'Ира'];
const LOST = 'Нет связи — переподключаемся, твоё место сохранено…';
const OTHER_TAB = 'Игра открыта в другой вкладке или на другом устройстве';

const myVote = (page: Page, name: string) => playerRow(page, name).getByRole('button', { name: 'Мой голос ✓' });

/** Seconds left on the round's timer. */
async function secondsLeft(page: Page): Promise<number> {
  const [minutes, seconds] = (await page.locator('.timer-value').innerText()).split(':').map(Number);
  return minutes! * 60 + seconds!;
}

test('a reload in the middle of a round: the same card, vote and timer', async ({ browser }) => {
  const phones = await Promise.all(NAMES.map((name) => openPhone(browser, name)));
  const [host, guest] = phones;
  await gatherInRoom(phones);
  await host!.page.getByRole('button', { name: 'Начать раунд' }).click();
  const card = await peekCard(guest!.page);
  await playerRow(guest!.page, 'Олег').getByRole('button', { name: 'Шпион?' }).click();
  await expect(myVote(guest!.page, 'Олег')).toBeVisible();

  // Let some time pass: a timer started again would show more than before.
  await expect.poll(() => secondsLeft(guest!.page)).toBeLessThan(8 * 60 - 1);
  const before = await secondsLeft(guest!.page);
  await guest!.page.reload();

  await expect(guest!.page.getByText('Раунд 1')).toBeVisible();
  await expect(myVote(guest!.page, 'Олег')).toBeVisible();
  expect(await secondsLeft(guest!.page)).toBeLessThanOrEqual(before);
  expect(await peekCard(guest!.page)).toEqual(card);
  // The others see one Аня, and her vote still counts.
  await expect(playerRow(host!.page, 'Аня')).toHaveCount(1);
  await expect(playerRow(host!.page, 'Олег').getByTitle('1 голос')).toBeVisible();
});

test('a lost connection: the place is kept, the phone comes back to what is happening now', async ({ browser }) => {
  const phones = await Promise.all(NAMES.map((name) => openPhone(browser, name)));
  const [host, guest] = phones;
  const network = await unreliableNetwork(guest!.page);
  await gatherInRoom(phones);
  await host!.page.getByRole('button', { name: 'Начать раунд' }).click();
  const card = await peekCard(guest!.page);
  const offlineAtHost = playerRow(host!.page, 'Аня').getByTitle('Нет связи — место сохранено');
  await expect(offlineAtHost).toHaveCount(0);

  // Lost: she is told so, the card still opens, the buttons don't work; the others see her offline.
  await network.drop();
  await expect(guest!.page.getByText(LOST)).toBeVisible();
  await expect(offlineAtHost).toBeVisible();
  expect(await peekCard(guest!.page)).toEqual(card);
  await expect(playerRow(guest!.page, 'Олег').getByRole('button')).toBeDisabled();

  // Back in the same round, without a tap.
  await network.restore();
  await expect(guest!.page.getByText(LOST)).toBeHidden({ timeout: 15_000 });
  await expect(offlineAtHost).toHaveCount(0);
  expect(await peekCard(guest!.page)).toEqual(card);

  // Lost again, and the round ends without her: she comes back straight to the results.
  await network.drop();
  await expect(offlineAtHost).toBeVisible();
  await host!.page.getByRole('button', { name: 'Закончить раунд без решения' }).click();
  await expect(host!.page.getByText('Итоги раунда 1')).toBeVisible();
  await expect(guest!.page.getByText('Раунд 1', { exact: true })).toBeVisible();
  await network.restore();
  await expect(guest!.page.getByText('Итоги раунда 1')).toBeVisible({ timeout: 15_000 });
});

test('the same player in a second tab: the first one steps aside and stays aside', async ({ browser }) => {
  const phones = await Promise.all(NAMES.map((name) => openPhone(browser, name)));
  const [host, guest] = phones;
  const context = guest!.page.context();
  const network = await unreliableNetwork(guest!.page);
  await gatherInRoom(phones);
  await host!.page.getByRole('button', { name: 'Начать раунд' }).click();
  const card = (await peekCards([guest!])).get('Аня');

  const second = await context.newPage();
  second.on('dialog', (dialog) => void dialog.accept()); // "are you sure?" on voting, as in openPhone
  await second.goto(host!.page.url());
  await expect(second.getByText('Раунд 1')).toBeVisible();
  expect(await peekCard(second)).toEqual(card);
  await expect(guest!.page.getByText(OTHER_TAB)).toBeVisible();
  await expect(playerRow(host!.page, 'Аня')).toHaveCount(1);

  // The first tab loses its connection and finds it again: it must not take the game back.
  const noServer = guest!.page.getByText('Нет связи с сервером…');
  await network.cut();
  await expect(noServer).toBeVisible();
  await expect(noServer).toBeHidden({ timeout: 15_000 });
  await expect(guest!.page.getByText(OTHER_TAB)).toBeVisible();
  // The answer to this comes after anything the tab has sent on connecting: it is not in the room.
  await guest!.page.getByRole('button', { name: 'Войти в комнату' }).click();
  await expect(guest!.page.getByText('В комнате уже идёт раунд', { exact: false })).toBeVisible();

  // The second one plays on.
  await playerRow(second, 'Олег').getByRole('button', { name: 'Шпион?' }).click();
  await expect(myVote(second, 'Олег')).toBeVisible();
  await expect(second.getByText(OTHER_TAB)).toHaveCount(0);
});
