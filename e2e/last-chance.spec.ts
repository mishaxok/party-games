import { expect, type Browser } from '@playwright/test';
import { gatherInRoom, openPhone, peekCard, peekCards, playerRow, test, trafficWithoutPack, type SeenCard } from './phones';

// The spy is voted out but may still win: one try to name the word, 45 seconds.

/** A round of words where both civilians have just voted for the spy. */
async function caughtSpy(browser: Browser) {
  const phones = await Promise.all(['Миша', 'Аня', 'Олег'].map((name) => openPhone(browser, name)));
  await gatherInRoom(phones);
  const host = phones[0]!.page;
  await host.getByRole('radiogroup', { name: 'Режим' }).getByRole('radio', { name: 'Слова' }).click();
  for (const { page } of phones.slice(1)) await expect(page.getByText('Режим: Слова')).toBeVisible();
  await host.getByRole('button', { name: 'Начать раунд' }).click();

  const cards = await peekCards(phones);
  const spy = phones.find((phone) => cards.get(phone.name)!.isSpy)!;
  const civilians = phones.filter((phone) => phone !== spy);
  const { location: word } = cards.get(civilians[0]!.name) as Extract<SeenCard, { isSpy: false }>;
  // Nobody is told who the spy is before the vote decides it.
  for (const { frames } of civilians) expect(frames.join('\n')).not.toContain('"spyName"');
  for (const { page } of civilians) await playerRow(page, spy.name).getByRole('button', { name: 'Шпион?' }).click();

  for (const { page } of phones) {
    await expect(page.getByText(`Шпиона вычислили: ${spy.name}!`)).toBeVisible();
    await expect(page.getByText('Последний шанс назвать слово')).toBeVisible();
    await expect(page.getByRole('timer')).toContainText(/0:[0-4]\d/);
    await expect(page.getByRole('button', { name: 'Шпион?' })).toHaveCount(0);
  }
  await expect(spy.page.getByText('Тебя вычислили. Одна попытка!')).toBeVisible();
  for (const { page } of civilians) {
    await expect(page.getByText(`${spy.name} выбирает ответ. Не подсказывайте!`)).toBeVisible();
    await expect(page.getByLabel('Твой ответ')).toHaveCount(0);
    expect(await peekCard(page)).toMatchObject({ location: word });
  }
  return { phones, spy, word };
}

test('caught, but the spy names the word and wins; a reload keeps the try', async ({ browser }) => {
  const { phones, spy, word } = await caughtSpy(browser);
  await spy.page.reload();
  await expect(spy.page.getByText('Тебя вычислили. Одна попытка!')).toBeVisible();
  await spy.page.getByLabel('Твой ответ').fill(word.toLowerCase());
  expect(trafficWithoutPack(spy, word)).not.toContain(word); // not before the answer
  await spy.page.getByRole('button', { name: 'Назвать', exact: true }).click();

  for (const { page } of phones) {
    await expect(page.getByText('Шпион победил')).toBeVisible();
    await expect(page.getByText(`Шпиона вычислили, но он назвал слово: «${word}»`)).toBeVisible();
  }
});

test('caught, and the last try is wrong: the civilians win', async ({ browser }) => {
  const { phones, spy, word } = await caughtSpy(browser);
  await spy.page.getByLabel('Твой ответ').fill('Абракадабра');
  expect(trafficWithoutPack(spy, word)).not.toContain(word);
  await spy.page.getByRole('button', { name: 'Назвать', exact: true }).click();

  for (const { page } of phones) {
    await expect(page.getByText('Мирные победили')).toBeVisible();
    await expect(page.getByText('Шпиона вычислили. Последняя попытка: «Абракадабра» — мимо')).toBeVisible();
    await expect(page.locator('.result-facts')).toContainText(`Слово: ${word}`);
  }
});
