import { expect } from '@playwright/test';
import { openPhone, peekCard, test, typeName } from './phones';

// More locations than fit on the spy's card: the finger that holds the card scrolls the list.
test('the spy reads a list of 80 locations to the end without letting go', async ({ browser }) => {
  const phones = await Promise.all(['Миша', 'Аня', 'Олег'].map((name) => openPhone(browser, name)));
  const [host, ...guests] = phones;
  await host!.page.goto('/spy');
  await typeName(host!.page, host!.name);
  await host!.page.getByRole('button', { name: 'Создать комнату' }).click();
  await expect(host!.page).toHaveURL(/\/spy\/[A-Z]{4}$/);
  for (const guest of guests) {
    await guest.page.goto(host!.page.url());
    await typeName(guest.page, guest.name);
    await guest.page.getByRole('button', { name: 'Войти в комнату' }).click();
    await expect(guest.page.getByText('Настройки выбирает хост')).toBeVisible();
  }
  await expect(host!.page.getByText('всего 40')).toBeVisible(); // a new room: not every set
  await host!.page.getByRole('button', { name: 'Выбрать все: Наборы локаций' }).click();
  await expect(host!.page.getByText('всего 80')).toBeVisible();
  await host!.page.getByRole('button', { name: 'Начать раунд' }).click();

  const seen = await Promise.all(phones.map((phone) => peekCard(phone.page)));
  const { page } = phones[seen.findIndex((card) => card.isSpy)]!;
  await page.getByRole('button', { name: /Твоя карточка/ }).hover();
  await page.mouse.down();
  await expect(page.getByText('Ты шпион')).toBeInViewport();
  const items = page.locator('.location-grid li');
  await expect(items).toHaveCount(80);
  await expect(items.last()).not.toBeInViewport();
  const box = page.viewportSize()!;
  await page.mouse.move(box.width / 2, 5, { steps: 5 });
  await expect(items.last()).toBeInViewport({ ratio: 1 });
  await page.mouse.up();
  await expect(items).toHaveCount(0);
});
