import { expect } from '@playwright/test';
import { openPhone, peekCard, readRules, rules, test, typeName, type Phone, type SeenCard } from './phones';

// Four friends, four phones: every player gets their own browser context
// (separate localStorage and cookies), just like separate devices.
const NAMES = ['Миша', 'Аня', 'Олег', 'Катя'];

test('four players play a full round: civilians catch the spy', async ({ browser }) => {
  const phones = await Promise.all(NAMES.map((name) => openPhone(browser, name)));
  const host = phones[0]!;
  const guests = phones.slice(1);

  // 1. The host creates a room; the address bar becomes the invite link.
  await host.page.goto('/spy');
  // The rules don't open by themselves, only with "?".
  await expect(host.page.getByRole('button', { name: 'Создать комнату' })).toBeEnabled();
  await expect(rules(host.page)).toBeHidden();
  await readRules(host.page);
  await typeName(host.page, host.name);
  await host.page.getByRole('button', { name: 'Создать комнату' }).click();
  await expect(host.page).toHaveURL(/\/spy\/[A-Z]{4}$/);
  const inviteLink = host.page.url();

  // 2. Friends open the link, type their names and join.
  for (const guest of guests) {
    await guest.page.goto(inviteLink);
    await typeName(guest.page, guest.name);
    await guest.page.getByRole('button', { name: 'Войти в комнату' }).click();
    await expect(guest.page.getByRole('button', { name: 'Поделиться ссылкой' })).toBeVisible(); // in the lobby
  }
  for (const phone of phones) {
    await expect(phone.page.getByText(`Игроки (${NAMES.length}/10)`)).toBeVisible();
  }
  for (const guest of guests) {
    await expect(guest.page.getByText('Ждём, пока хост начнёт раунд')).toBeVisible();
  }
  // A reload returns to the lobby; "?" works there too, and ✕ closes the rules right away.
  const guestPage = guests[0]!.page;
  await guestPage.reload();
  await expect(guestPage.getByRole('button', { name: 'Поделиться ссылкой' })).toBeVisible();
  await guestPage.getByRole('button', { name: 'Как играть' }).click();
  await expect(rules(guestPage)).toBeVisible();
  await guestPage.getByRole('button', { name: 'Закрыть' }).click();
  await expect(rules(guestPage)).toBeHidden();

  // 3. The host starts the round: everyone gets a hidden card.
  await host.page.getByRole('button', { name: 'Начать раунд' }).click();
  for (const phone of phones) {
    await expect(phone.page.getByRole('button', { name: /Твоя карточка/ })).toBeVisible();
  }

  // 4. Everyone peeks: exactly one spy, the others share one location with different roles.
  const cards = new Map<Phone, SeenCard>();
  for (const phone of phones) cards.set(phone, await peekCard(phone.page));
  const spies = phones.filter((p) => cards.get(p)!.isSpy);
  expect(spies).toHaveLength(1);
  const spy = spies[0]!;
  const civilians = phones.filter((p) => p !== spy);
  const civilianCards = civilians.map((p) => cards.get(p) as Extract<SeenCard, { isSpy: false }>);
  const location = civilianCards[0]!.location;
  expect(civilianCards.every((c) => c.location === location)).toBe(true);
  expect(new Set(civilianCards.map((c) => c.role)).size).toBe(civilians.length);

  // 5. Secrets never reach a civilian's browser: not who the spy is, not other civilians' roles.
  for (const [i, civilian] of civilians.entries()) {
    const traffic = civilian.frames.join('\n');
    // Match the card field exactly: a role may be part of the location name ("Стоматолог" / "Стоматология").
    const roleField = (role: string) => `"role":${JSON.stringify(role)}`;
    expect(traffic).toContain(roleField(civilianCards[i]!.role)); // we do see this phone's traffic
    expect(traffic).not.toContain('"isSpy":true');
    expect(traffic).not.toContain('"spyName"'); // only sent with the results
    for (const [j, other] of civilianCards.entries()) {
      if (j !== i) expect(traffic).not.toContain(roleField(other.role));
    }
  }

  // 6. Civilians vote for the spy. 3 of 4 votes is a majority: the spy is caught.
  for (const civilian of civilians) {
    const row = civilian.page.getByRole('listitem').filter({ hasText: spy.name });
    await row.getByRole('button', { name: 'Шпион?' }).click();
    await expect(row.getByRole('button', { name: /Мой голос/ }).or(civilian.page.getByText('Шпиона вычислили'))).toBeVisible();
  }

  // The spy's last try, a wrong location: the round ends.
  await expect(spy.page.getByText('Тебя вычислили. Одна попытка!')).toBeVisible();
  const answers = spy.page.locator('.guess-list').getByRole('button');
  const names = await answers.allInnerTexts();
  await answers.nth(names.findIndex((name) => name !== location)).click();

  // 7. Everyone sees the same results.
  for (const phone of phones) {
    const page = phone.page;
    await expect(page.getByText('Мирные победили')).toBeVisible();
    const facts = page.locator('.result-facts');
    await expect(facts).toContainText(`Шпион: ${spy.name}`);
    await expect(facts).toContainText(`Локация: ${location}`);
  }
});
