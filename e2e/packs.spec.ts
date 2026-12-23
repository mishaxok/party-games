import { expect } from '@playwright/test';
import { test } from './phones';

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
  // The preview shows the mistake as you type, before saving.
  await expect(page.getByRole('list', { name: 'Ошибки' })).toContainText('Строка 4: После двоеточия нужны роли');
  await expect(page.getByText('Сначала исправь ошибки')).toBeVisible();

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
  await first.getByRole('button', { name: 'Удалить пак' }).click();
  await expect(first).toContainText('Вернуть его не получится');
  await first.getByRole('button', { name: 'Отмена' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(2);

  await first.getByRole('button', { name: 'Удалить пак' }).click();
  await first.getByRole('button', { name: 'Да, удалить' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list).toContainText('Вечеринка 2');

  await page.reload();
  await expect(list.getByRole('listitem')).toHaveCount(1);
});

test('a player edits a pack, watching the preview, and switches its type', async ({ page }) => {
  await page.goto('/packs');
  await page.getByRole('button', { name: 'Новый пак' }).click();
  const text = page.getByLabel('Текст пака');
  const preview = page.getByRole('region', { name: 'Предпросмотр' });
  const type = page.getByRole('radiogroup', { name: 'Тип пака' });

  // The preview follows the text: title, type (found by itself), categories, items with roles.
  await text.fill(PACK);
  await expect(preview.getByRole('heading', { name: 'Вечеринка' })).toBeVisible();
  await expect(preview).toContainText('Локации · 5 локаций');
  await expect(preview.getByRole('heading', { name: 'Улица' })).toBeVisible();
  await expect(preview).toContainText('Крыша — романтик, кот');
  await expect(type.getByRole('radio', { name: 'Локации' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('(определён сам)')).toBeVisible();

  // Repeats are dropped, and the editor says so.
  await text.fill(PACK + '\nкухня: шеф');
  await expect(page.getByRole('list', { name: 'Исправлено само' })).toContainText('«кухня» уже есть в строке 3');
  await page.getByRole('button', { name: 'Сохранить' }).click();
  const list = page.getByRole('list', { name: 'Мои паки' });
  await expect(list.getByRole('listitem')).toHaveCount(1);

  // Edit it in place: the saved text comes back, change it, switch to words.
  await list.getByRole('button', { name: 'Изменить' }).click();
  await expect(page.getByRole('heading', { name: 'Изменить «Вечеринка»' })).toBeVisible();
  await expect(text).toHaveValue(/^# Вечеринка\n\n## Дом\nКухня: повар, гость/);
  await text.fill(PACK.replace('# Вечеринка', '# Слова для вечеринки'));
  await type.getByRole('radio', { name: 'Слова' }).click();
  await expect(preview).toContainText('Слова · 5 слов');
  await expect(preview).not.toContainText('романтик');
  await expect(page.getByText('текст после двоеточия не сохранится')).toBeVisible();
  await page.getByRole('button', { name: 'Сохранить' }).click();

  await expect(list).toContainText('Слова для вечеринки');
  await expect(list).toContainText('Слова · 5 слов');

  // Leaving with unsaved changes asks first.
  await list.getByRole('button', { name: 'Изменить' }).click();
  await text.fill('# Черновик');
  page.once('dialog', (dialog) => void dialog.dismiss());
  await page.getByRole('button', { name: 'Отмена' }).click();
  await expect(text).toHaveValue('# Черновик'); // "no": still editing
  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: 'Отмена' }).click();
  await expect(list).toContainText('Слова для вечеринки');

  await page.reload();
  await expect(list).toContainText('Слова · 5 слов');
});
