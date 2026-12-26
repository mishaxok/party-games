import { expect } from '@playwright/test';
import { openPhone, peekCard, test, typeName, type SeenCard } from './phones';

// The host plays a round on their own pack: made in "Мои паки", chosen in the lobby.
const LOCATIONS = ['Чердак', 'Подвал', 'Сарай', 'Гараж', 'Баня'];
const PACK = ['# Дача', ...LOCATIONS.map((name) => `${name}: хозяин, гость, сосед`)].join('\n');
const BUILT_IN = ['Город', 'Отдых', 'Необычное', 'Работа'];

test('a round on the host’s own pack: guests see its name and size, not its locations', async ({ browser }) => {
  const phones = await Promise.all(['Миша', 'Аня', 'Олег'].map((name) => openPhone(browser, name)));
  const host = phones[0]!;
  const guests = phones.slice(1);

  // 1. The host makes a pack (this browser keeps the key to it).
  await host.page.goto('/packs');
  await host.page.getByRole('button', { name: 'Новый пак' }).click();
  await host.page.getByRole('button', { name: 'Вставить списком' }).click();
  await host.page.getByLabel('Список', { exact: true }).fill(PACK);
  await host.page.getByRole('button', { name: 'Добавить в пак' }).click();
  await host.page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(host.page.getByRole('list', { name: 'Мои паки' })).toContainText('Дача');

  // 2. A room of three.
  await host.page.goto('/spy');
  await typeName(host.page, host.name);
  await host.page.getByRole('button', { name: 'Создать комнату' }).click();
  await expect(host.page).toHaveURL(/\/spy\/[A-Z]{4}$/);
  for (const guest of guests) {
    await guest.page.goto(host.page.url());
    await typeName(guest.page, guest.name);
    await guest.page.getByRole('button', { name: 'Войти в комнату' }).click();
    await expect(guest.page.getByText('Настройки выбирает хост')).toBeVisible();
  }

  // 3. The host switches the pack on and the built-in sets off.
  // A box changes once the server says so (the room's settings come back), so click and wait.
  const sets = host.page.locator('.toggle-list li');
  const box = (name: string) => sets.filter({ hasText: name }).getByRole('checkbox');
  await box('Дача').click();
  await expect(box('Дача')).toBeChecked();
  await expect(host.page.getByText('всего 45')).toBeVisible(); // 4 × 10 built-in + 5
  for (const name of BUILT_IN) {
    await box(name).click();
    await expect(box(name)).not.toBeChecked();
  }
  await expect(host.page.getByText(/всего 5$/)).toBeVisible();
  // The last chosen set can't be switched off.
  await expect(box('Дача')).toBeDisabled();

  // "All" and "none" for the built-in sets: in one tap, and the own pack stays.
  await host.page.getByRole('button', { name: 'Выбрать все: Наборы локаций' }).click();
  await expect(host.page.getByText('всего 85')).toBeVisible(); // 8 × 10 + 5
  await host.page.getByRole('button', { name: 'Снять все: Далеко и необычно' }).click();
  await expect(host.page.getByText('всего 55')).toBeVisible();
  await expect(box('Необычное')).not.toBeChecked();
  await host.page.getByRole('button', { name: 'Выбрать все: Наборы локаций' }).click();
  await expect(host.page.getByText('всего 85')).toBeVisible();
  await host.page.getByRole('button', { name: 'Снять все: Наборы локаций' }).click();
  await expect(host.page.getByText(/всего 5$/)).toBeVisible();

  // 4. Guests see the name and the count, and nothing of the pack reaches them before the round.
  for (const guest of guests) {
    await expect(guest.page.getByText('Локации: Дача (5)')).toBeVisible();
    const traffic = guest.frames.join('\n');
    for (const name of LOCATIONS) expect(traffic).not.toContain(name);
  }

  // 5. The round: civilians are somewhere at the dacha, the spy picks from its 5 places.
  await host.page.getByRole('button', { name: 'Начать раунд' }).click();
  const cards = new Map<string, SeenCard>();
  for (const phone of phones) {
    await expect(phone.page.getByRole('button', { name: /Твоя карточка/ })).toBeVisible();
    cards.set(phone.name, await peekCard(phone.page));
  }
  const spy = phones.find((p) => cards.get(p.name)!.isSpy)!;
  const civilian = cards.get(phones.find((p) => p !== spy)!.name) as Extract<SeenCard, { isSpy: false }>;
  expect(LOCATIONS).toContain(civilian.location);
  expect(['хозяин', 'гость', 'сосед']).toContain(civilian.role);

  await spy.page.getByRole('button', { name: /Я шпион/ }).click();
  const sheet = spy.page.getByRole('dialog', { name: 'Назвать локацию' });
  await expect(sheet.getByRole('listitem')).toHaveCount(LOCATIONS.length);
  await sheet.getByRole('button', { name: civilian.location }).click();
  for (const phone of phones) {
    await expect(phone.page.getByText('Шпион победил')).toBeVisible();
  }
});
