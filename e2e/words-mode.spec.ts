import { expect } from '@playwright/test';
import { openPhone, peekCard, test, typeName, type SeenCard } from './phones';

// Words mode: civilians share a word, the spy knows only its category and types a guess.
const WORD_PACKS = [
  'Животные', 'Еда', 'Профессии', 'Предметы', 'Транспорт', 'Страны', 'Города мира',
  'Виды спорта', 'Фильмы и мультфильмы', 'Супергерои и злодеи', 'Музыка', 'Бренды', 'Видеоигры',
];

test('a round of words: the spy reads the category and types the word', async ({ browser }) => {
  const phones = await Promise.all(['Миша', 'Аня', 'Олег'].map((name) => openPhone(browser, name)));
  const host = phones[0]!;
  const guests = phones.slice(1);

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

  // The host switches to words: built-in word packs, all chosen (13 × 25: not those about one game).
  await host.page.getByRole('radiogroup', { name: 'Режим' }).getByRole('radio', { name: 'Слова' }).click();
  await expect(host.page.getByText('Паки слов')).toBeVisible();
  await expect(host.page.getByText('всего 325')).toBeVisible();
  for (const guest of guests) {
    await expect(guest.page.getByText('Режим: Слова')).toBeVisible();
    await expect(guest.page.getByText('(325)')).toBeVisible();
  }

  await host.page.getByRole('button', { name: 'Начать раунд' }).click();
  const cards = new Map<string, SeenCard>();
  for (const phone of phones) {
    await expect(phone.page.getByRole('button', { name: /Твоя карточка/ })).toBeVisible();
    cards.set(phone.name, await peekCard(phone.page));
  }
  const spy = phones.find((p) => cards.get(p.name)!.isSpy)!;
  const spyCard = cards.get(spy.name) as Extract<SeenCard, { isSpy: true }>;
  const civilians = phones.filter((p) => p !== spy).map((p) => cards.get(p.name) as Extract<SeenCard, { isSpy: false }>);
  const word = civilians[0]!.location;
  expect(civilians.map((c) => c.location)).toEqual([word, word]);
  expect(civilians.every((c) => c.role === '')).toBe(true); // no roles with words
  expect(WORD_PACKS).toContain(spyCard.category);

  // The word never reaches the spy's phone before the results. The list of packs is public, and a
  // few words are pack names too ("Counter-Strike" has its own pack): leave those names out.
  const packName = `"name":${JSON.stringify(word)},"wordCount":`;
  const traffic = spy.frames.join('\n');
  expect(traffic).toContain('"isSpy":true'); // we do see this phone's traffic
  expect(traffic.replaceAll(packName, '')).not.toContain(word);

  // The spy types it in lower case.
  await spy.page.getByRole('button', { name: /Я шпион — назвать слово/ }).click();
  const sheet = spy.page.getByRole('dialog', { name: 'Назвать слово' });
  await expect(sheet).toContainText(`Категория: ${spyCard.category}`);
  const submit = sheet.getByRole('button', { name: 'Назвать', exact: true });
  await expect(submit).toBeDisabled(); // nothing typed yet
  await sheet.getByLabel('Твой ответ').fill(word.toLowerCase());
  await expect(submit).toBeEnabled();
  await submit.click();

  for (const phone of phones) {
    await expect(phone.page.getByText('Шпион победил')).toBeVisible();
    await expect(phone.page.locator('.result-facts')).toContainText(`Слово: ${word}`);
  }
});
