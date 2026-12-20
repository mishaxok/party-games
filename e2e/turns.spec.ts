import { expect, test, type Page } from '@playwright/test';
import { openPhone, skipRules, typeName, type Phone } from './phones';

// "Чей ход": everyone sees who asks; the asker taps whom they asked and the turn passes on.
test('the turn passes to whoever was asked, never straight back', async ({ browser }) => {
  const phones = await Promise.all(['Миша', 'Аня', 'Олег'].map((name) => openPhone(browser, name)));
  const host = phones[0]!;
  const guests = phones.slice(1);

  await host.page.goto('/spy');
  await skipRules(host.page);
  await typeName(host.page, host.name);
  await host.page.getByRole('button', { name: 'Создать комнату' }).click();
  await expect(host.page).toHaveURL(/\/spy\/[A-Z]{4}$/);
  for (const guest of guests) {
    await guest.page.goto(host.page.url());
    await skipRules(guest.page);
    await typeName(guest.page, guest.name);
    await guest.page.getByRole('button', { name: 'Войти в комнату' }).click();
    await expect(guest.page.getByText('Настройки выбирает хост')).toBeVisible();
  }
  await host.page.getByRole('button', { name: 'Начать раунд' }).click();

  const turn = (page: Page) => page.getByRole('region', { name: 'Чей ход' });
  /** Who has the "your turn" panel; everyone else must see their name. */
  async function askerNow(): Promise<Phone> {
    await expect(async () => {
      const mine = await Promise.all(phones.map((p) => turn(p.page).getByRole('button').count()));
      expect(mine.filter((n) => n > 0)).toHaveLength(1);
    }).toPass();
    const counts = await Promise.all(phones.map((p) => turn(p.page).getByRole('button').count()));
    const asker = phones[counts.findIndex((n) => n > 0)]!;
    for (const phone of phones) {
      if (phone !== asker) await expect(turn(phone.page)).toContainText(`спрашивает: ${asker.name}`);
    }
    return asker;
  }

  // 1. The first asker (chosen by the game) may ask either of the other two.
  const first = await askerNow();
  await expect(turn(first.page)).toContainText('Ты спрашиваешь первым!');
  const others = phones.filter((p) => p !== first);
  await expect(turn(first.page).getByRole('button')).toHaveCount(2);
  await turn(first.page).getByRole('button', { name: others[0]!.name }).click();

  // 2. Now the one asked asks, but not straight back: only the third player is offered.
  const second = await askerNow();
  expect(second).toBe(others[0]);
  await expect(turn(second.page)).toContainText('Твоя очередь спрашивать!');
  await expect(turn(second.page)).toContainText(`${first.name} только что спрашивал(а) тебя`);
  await expect(turn(second.page).getByRole('button')).toHaveCount(1);
  await turn(second.page).getByRole('button', { name: others[1]!.name }).click();

  // 3. The third player may ask the first one again (they didn't just ask them).
  const third = await askerNow();
  expect(third).toBe(others[1]);
  await expect(turn(third.page).getByRole('button', { name: first.name })).toBeVisible();
});
