import { expect, type Page } from '@playwright/test';
import { gatherInRoom, openPhone, playerRow, test, type Phone } from './phones';

// "Чей ход": the asker chooses whom to ask, asks aloud and confirms; only then the turn passes.
test('a turn in two steps: choose, take it back, ask, confirm', async ({ browser }) => {
  const phones = await Promise.all(['Миша', 'Аня', 'Олег'].map((name) => openPhone(browser, name)));
  await gatherInRoom(phones);
  await phones[0]!.page.getByRole('button', { name: 'Начать раунд' }).click();

  const turn = (page: Page) => page.getByRole('region', { name: 'Чей ход' });
  const button = (phone: Phone, name: string) => turn(phone.page).getByRole('button', { name, exact: true });
  const others = (...not: Phone[]) => phones.filter((phone) => !not.includes(phone));

  /** Step 2 on every phone: `asker` is asking `target`. */
  async function expectAsking(asker: Phone, target: Phone) {
    await expect(turn(asker.page)).toContainText(`Ты → ${target.name}`);
    await expect(turn(asker.page)).toContainText('Задай вопрос вслух');
    await expect(turn(target.page)).toHaveText(`${asker.name} спрашивает тебя. Слушай вопрос`);
    for (const { page } of others(asker, target)) await expect(turn(page)).toHaveText(`${asker.name} → ${target.name}`);
    for (const { page } of others(asker)) await expect(turn(page).getByRole('button')).toHaveCount(0);
    for (const { page } of phones) {
      await expect(playerRow(page, asker.name).getByTitle('Сейчас спрашивает')).toBeVisible();
      await expect(playerRow(page, target.name).getByTitle('Сейчас спрашивают')).toBeVisible();
    }
  }

  // 1. The first asker (chosen by the game) may ask either of the other two.
  await expect
    .poll(async () => (await Promise.all(phones.map(({ page }) => turn(page).getByRole('button').count()))).sort())
    .toEqual([0, 0, 2]);
  const counts = await Promise.all(phones.map(({ page }) => turn(page).getByRole('button').count()));
  const first = phones[counts.indexOf(2)]!;
  const [second, third] = others(first) as [Phone, Phone];
  await expect(turn(first.page)).toContainText('Ты начинаешь 🎤');
  await expect(turn(first.page)).toContainText('Выбери, кого спросишь');
  for (const { page } of others(first)) await expect(turn(page)).toHaveText(`🎤 ${first.name} начинает`);

  // 2. The wrong name: "choose someone else" brings the names back, the turn hasn't moved.
  await button(first, third.name).click();
  await expect(button(first, 'Вопрос задан')).toBeDisabled(); // a double tap must not confirm
  await expectAsking(first, third);
  await button(first, 'Выбрать другого').click();
  await expect(turn(first.page)).toContainText('Ты начинаешь 🎤');
  await expect(turn(third.page)).toHaveText(`🎤 ${first.name} начинает`);

  // 3. The right one. A reload shows the same step; the turn passes only when the question is asked.
  await button(first, second.name).click();
  await expectAsking(first, second);
  await first.page.reload();
  await second.page.reload();
  await expectAsking(first, second);
  await button(first, 'Вопрос задан').click();

  // 4. Now the one asked answers and asks, but not straight back: only the third player is offered.
  await expect(turn(second.page)).toContainText('Ответь вслух.');
  await expect(turn(second.page)).toContainText('Потом выбери, кого спросишь ты');
  await expect(turn(second.page)).toContainText(`${first.name} только что спрашивал(а) тебя`);
  await expect(turn(second.page).getByRole('button')).toHaveText([third.name]);
  for (const { page } of others(second)) {
    await expect(turn(page)).toHaveText(`🎤 ${second.name} отвечает, потом задаёт вопрос`);
  }

  // 5. The third player may ask the first one again (they didn't just ask them).
  await button(second, third.name).click();
  await expectAsking(second, third);
  await button(second, 'Вопрос задан').click();
  await expect(button(third, first.name)).toBeVisible();
});
