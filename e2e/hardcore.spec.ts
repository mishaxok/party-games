import { expect } from '@playwright/test';
import { openPhone, peekCard, rules, skipRules, test, typeName, type SeenCard } from './phones';

// Hardcore: the spy sees no list and no category, and types the location.
test('hardcore: the spy sees nothing and types the location', async ({ browser }) => {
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

  const difficulty = host.page.getByRole('radiogroup', { name: 'Сложность' });
  await expect(difficulty.getByRole('radio', { name: 'Обычный' })).toBeChecked(); // the default
  await difficulty.getByRole('radio', { name: 'Хардкор' }).click();
  await expect(difficulty.getByRole('radio', { name: 'Хардкор' })).toBeChecked();
  await expect(host.page.getByText('Шпион не видит ничего и вписывает локацию сам.')).toBeVisible();
  for (const guest of guests) await expect(guest.page.getByText('Сложность: Хардкор')).toBeVisible();

  // "?" tells the rules of this room: its choices on top, and a card for the difficulty.
  const reader = guests[0]!.page;
  await reader.getByRole('button', { name: 'Как играть' }).click();
  await expect(rules(reader).getByText('В этой комнате: Локации · Хардкор · Вживую')).toBeVisible();
  await expect(rules(reader).getByRole('heading', { name: 'Один из вас — шпион' })).toBeVisible();
  while (await reader.getByRole('button', { name: 'Дальше' }).isVisible()) {
    await reader.getByRole('button', { name: 'Дальше' }).click();
  }
  await expect(rules(reader).getByRole('heading', { name: 'Сложность «Хардкор»' })).toBeVisible();
  await expect(rules(reader).getByText(/Шпион не видит ничего.*Вписать локацию можно один раз/)).toBeVisible();
  await reader.getByRole('button', { name: 'Понятно, играем!' }).click();
  await expect(rules(reader)).toBeHidden();

  await host.page.getByRole('button', { name: 'Начать раунд' }).click();
  const cards = new Map<string, SeenCard>();
  for (const phone of phones) {
    await expect(phone.page.getByRole('button', { name: /Твоя карточка/ })).toBeVisible();
    cards.set(phone.name, await peekCard(phone.page));
  }
  const spy = phones.find((p) => cards.get(p.name)!.isSpy)!;
  const civilian = cards.get(phones.find((p) => p !== spy)!.name) as Extract<SeenCard, { isSpy: false }>;
  expect(cards.get(spy.name)).toEqual({ isSpy: true, category: '' }); // no category on the card

  // Nothing about the location reaches the spy's phone: no list, no category.
  const traffic = spy.frames.join('\n');
  expect(traffic).toContain('"choices":null');
  expect(traffic).toContain('"category":null');
  expect(traffic).not.toContain(civilian.location);

  // The spy types the location (any case) instead of picking it.
  await spy.page.getByRole('button', { name: /Я шпион — назвать локацию/ }).click();
  const sheet = spy.page.getByRole('dialog', { name: 'Назвать локацию' });
  await expect(sheet.getByRole('list')).toHaveCount(0);
  await expect(sheet.getByText('Категория')).toHaveCount(0);
  await sheet.getByLabel('Твой ответ').fill(civilian.location.toLowerCase());
  await sheet.getByRole('button', { name: 'Назвать', exact: true }).click();

  for (const phone of phones) {
    await expect(phone.page.getByText('Шпион победил')).toBeVisible();
    await expect(phone.page.locator('.result-facts')).toContainText(`Локация: ${civilian.location}`);
  }
});
