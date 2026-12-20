import { expect, test } from '@playwright/test';

// "Мои паки" on a phone: create (with a mistake first), survive a reload, copy, import, delete.
test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

const PACK = [
  '# Вечеринка',
  '## Дом',
  'Кухня: повар, гость',
  'Балкон: курильщик',
  '## Улица',
  'Двор: дворник, сосед',
  'Подъезд: консьерж',
  'Крыша: романтик, кот',
].join('\n');

test('a player creates, keeps, copies, imports and deletes packs', async ({ page }) => {
  // From the Spy home screen.
  await page.goto('/spy');
  await page.getByRole('button', { name: 'Закрыть' }).click(); // the rules open on a first visit
  await page.getByRole('link', { name: /Мои паки/ }).click();
  await expect(page).toHaveURL(/\/packs$/);
  await expect(page.getByRole('heading', { name: 'Мои паки' })).toBeVisible();
  await expect(page.getByText('Паков пока нет')).toBeVisible();

  // A mistake first: line numbers point at it, nothing is saved.
  await page.getByRole('button', { name: 'Новый пак' }).click();
  const text = page.getByLabel('Текст пака');
  await text.fill(PACK.replace('Балкон: курильщик', 'Балкон:'));
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByRole('list', { name: 'Ошибки' })).toContainText('Строка 4: После двоеточия нужны роли');

  await text.fill(PACK);
  await page.getByRole('button', { name: 'Сохранить' }).click();
  const list = page.getByRole('list', { name: 'Мои паки' });
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list).toContainText('Вечеринка');
  await expect(list).toContainText('Локации · 5 локаций');

  // The key stays in this browser: the pack is still there after a reload.
  await page.reload();
  await expect(list.getByRole('listitem')).toHaveCount(1);

  // Copy → the pack as text.
  await list.getByRole('button', { name: 'Скопировать' }).click();
  await expect(list.getByRole('button', { name: 'Скопировано' })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('# Вечеринка\n\n## Дом\nКухня: повар, гость\nБалкон: курильщик\n');

  // Import: paste the copied text as a new pack (a friend would do this).
  await page.getByRole('button', { name: 'Новый пак' }).click();
  await text.fill(copied.replace('# Вечеринка', '# Вечеринка 2'));
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(2);

  // Delete asks first; "Отмена" keeps the pack.
  const first = list.getByRole('listitem').first(); // oldest first: the original "Вечеринка"
  await first.getByRole('button', { name: 'Удалить' }).click();
  await expect(first).toContainText('Вернуть его не получится');
  await first.getByRole('button', { name: 'Отмена' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(2);

  await first.getByRole('button', { name: 'Удалить' }).click();
  await first.getByRole('button', { name: 'Да, удалить' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list).toContainText('Вечеринка 2');

  await page.reload();
  await expect(list.getByRole('listitem')).toHaveCount(1);
});
