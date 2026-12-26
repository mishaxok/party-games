import { expect, type Page } from '@playwright/test';
import { openPhone, test } from './phones';

// "Мои паки" on a phone: made field by field or from a list, corrected, shared by a code, deleted.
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

const myPacks = (page: Page) => page.getByRole('list', { name: 'Мои паки' });
const save = (page: Page) => page.getByRole('button', { name: 'Сохранить' }).click();

async function newPackFromList(page: Page, text: string) {
  await page.getByRole('button', { name: 'Новый пак' }).click();
  await page.getByRole('button', { name: 'Вставить списком' }).click();
  await page.getByLabel('Список', { exact: true }).fill(text);
  await page.getByRole('button', { name: 'Добавить в пак' }).click();
}

test('words one by one: the counter, a repeat, a correction, the last word not added by hand', async ({ page }) => {
  // From the Spy home screen.
  await page.goto('/spy');
  await page.getByRole('link', { name: /Мои паки/ }).click();
  await expect(page).toHaveURL(/\/packs$/);
  await expect(page.getByText('Паков пока нет')).toBeVisible();
  await page.getByRole('button', { name: 'Новый пак' }).click();

  // Nothing filled in: the mistakes stand at their fields, nothing is saved.
  await save(page);
  await expect(page.getByText('Напиши название')).toBeVisible();
  await expect(page.getByText('Выбери, что в паке')).toBeVisible();
  await expect(page.getByLabel('Название пака')).toBeFocused();

  await page.getByLabel('Название пака').fill('Зверинец');
  await expect(page.getByText('Напиши название')).toBeHidden();
  await page.getByRole('radio', { name: 'Слова' }).click();

  // Enter adds and the cursor stays; the button does the same.
  const word = page.getByLabel('Новое слово', { exact: true });
  await word.fill('Кот');
  await word.press('Enter');
  await expect(word).toHaveValue('');
  await expect(word).toBeFocused();
  await word.fill('Пёс');
  await page.getByRole('button', { name: 'Добавить: новое слово' }).click();
  await expect(page.getByText('2 слова — нужно хотя бы 5')).toBeVisible();

  await save(page);
  await expect(page.getByText('Пока не сохранить')).toBeVisible(); // too few

  await word.fill('кот');
  await word.press('Enter');
  await expect(page.getByText('Уже есть в этом паке')).toBeVisible();
  for (const text of ['Лиса', 'Волк', 'Ошибка']) {
    await word.fill(text);
    await word.press('Enter');
  }

  // Correct one, remove one, and leave the last typed but not added.
  const rows = page.getByLabel('Слово', { exact: true });
  await rows.nth(0).fill('Кошка');
  await page.getByRole('button', { name: 'Удалить «Ошибка»' }).click();
  await expect(rows).toHaveCount(4);
  await word.fill('Ёж');
  await save(page);
  await expect(myPacks(page)).toContainText('Зверинец');
  await expect(myPacks(page)).toContainText('Слова · 5 слов');

  await page.getByRole('button', { name: 'Изменить' }).click();
  await expect(rows).toHaveCount(5);
  await expect(rows.nth(0)).toHaveValue('Кошка');
  await expect(rows.nth(4)).toHaveValue('Ёж');
});

test('locations with roles and a category; switching the type warns about the roles', async ({ page }) => {
  await page.goto('/packs');
  await page.getByRole('button', { name: 'Новый пак' }).click();
  await page.getByLabel('Название пака').fill('Дача');
  await page.getByRole('radio', { name: 'Локации' }).click();

  const location = page.getByLabel('Новая локация', { exact: true });
  const role = page.getByLabel('Новая роль', { exact: true });
  // A new location opens at once, ready for its roles; commas make several.
  for (const name of ['Баня', 'Сарай', 'Гараж', 'Чердак']) {
    await location.fill(name);
    await location.press('Enter');
    await expect(role).toBeFocused();
    await role.fill('хозяин, гость');
    await role.press('Enter');
    await expect(page.getByLabel('Роль', { exact: true })).toHaveCount(2);
  }

  // The fifth goes to a category, and its roles are forgotten.
  await page.getByRole('button', { name: '+ Категория' }).click();
  await page.getByLabel('Название категории').fill('Участок');
  const yard = page.getByRole('group', { name: 'Участок' });
  await yard.getByLabel('Новая локация', { exact: true }).fill('Огород');
  await yard.getByLabel('Новая локация', { exact: true }).press('Enter');
  await page.getByRole('button', { name: 'Свернуть' }).click();
  await save(page);
  await expect(page.getByText('Нужна хотя бы 1 роль')).toBeVisible(); // unfolded by itself
  await expect(role).toBeFocused();
  await role.fill('садовник');
  await role.press('Enter');

  await page.getByRole('radio', { name: 'Слова' }).click();
  await expect(page.getByText('роли пропадут')).toBeVisible();
  await page.getByRole('radio', { name: 'Локации' }).click();
  await expect(page.getByText('роли пропадут')).toBeHidden();
  await save(page);
  await expect(myPacks(page)).toContainText('Локации · 5 локаций');

  await page.getByRole('button', { name: 'Изменить' }).click();
  await expect(page.getByRole('group', { name: 'Без категории' })).toContainText('Баня2 роли');
  await expect(page.getByRole('group', { name: 'Участок' })).toContainText('Огород1 роль');
});

test('a pack from a list: kept after a reload, deleted', async ({ page }) => {
  await page.goto('/packs');
  await newPackFromList(page, PACK);
  await expect(page.getByLabel('Название пака')).toHaveValue('Вечеринка');
  await expect(page.getByRole('radio', { name: 'Локации' })).toBeChecked();
  await expect(page.getByRole('group', { name: 'Улица' })).toContainText('Крыша2 роли');
  await save(page);
  const list = myPacks(page);
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list).toContainText('Локации · 5 локаций');

  // The key stays in this browser: the pack is still there after a reload.
  await page.reload();
  await expect(list.getByRole('listitem')).toHaveCount(1);

  await newPackFromList(page, PACK.replace('# Вечеринка', '# Вечеринка 2'));
  await save(page);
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

test('leaving with unsaved changes asks first', async ({ page }) => {
  await page.goto('/packs');
  await page.getByRole('button', { name: 'Новый пак' }).click();
  const title = page.getByLabel('Название пака');
  await title.fill('Черновик');
  page.once('dialog', (dialog) => void dialog.dismiss());
  await page.getByRole('button', { name: 'Отмена' }).click();
  await expect(title).toHaveValue('Черновик'); // "no": still editing
  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: 'Отмена' }).click();
  await expect(title).toBeHidden();
});

test('a friend adds a pack by its code and gets a copy of their own', async ({ page, browser }) => {
  await page.goto('/packs');
  await newPackFromList(page, PACK);
  await save(page);
  await page.getByRole('button', { name: 'Поделиться' }).click();
  await page.getByRole('button', { name: 'Получить код' }).click();
  await page.getByRole('button', { name: 'Скопировать код' }).click();
  await expect(page.getByRole('button', { name: 'Скопировано' })).toBeVisible();
  const code = await page.evaluate(() => navigator.clipboard.readText());
  expect(code).toMatch(/^[A-Z]{4}$/);
  await expect(myPacks(page)).toContainText(`5 локаций · код ${code}`);

  // Another phone: a typo first, then the code in small letters.
  const { page: friend } = await openPhone(browser, 'Аня');
  await friend.goto('/packs');
  await friend.getByRole('button', { name: 'Добавить по коду' }).click();
  const field = friend.getByLabel('Код пака');
  await field.fill('IIII'); // no code has an I
  await friend.getByRole('button', { name: 'Найти' }).click();
  await expect(friend.getByText('Пака с таким кодом нет')).toBeVisible();
  await field.fill(code.toLowerCase());
  await field.press('Enter');
  await expect(friend.getByRole('status')).toContainText('Вечеринка');
  await expect(friend.getByRole('status')).toContainText('Локации · 5 локаций');
  await friend.getByRole('button', { name: 'Добавить себе' }).click();
  await expect(myPacks(friend).getByRole('listitem')).toHaveCount(1);

  // The copy is the friend's: renamed there, unchanged here.
  await friend.getByRole('button', { name: 'Изменить' }).click();
  await friend.getByLabel('Название пака').fill('Анина вечеринка');
  await save(friend);
  await expect(myPacks(friend)).toContainText('Анина вечеринка');
  await page.reload();
  await expect(myPacks(page).getByRole('heading', { name: 'Вечеринка' })).toBeVisible();

  // Turned off: the code opens nothing, the copy stays.
  await page.getByRole('button', { name: 'Поделиться' }).click();
  await page.getByRole('button', { name: 'Отключить код' }).click();
  await expect(page.getByRole('button', { name: 'Получить код' })).toBeVisible();
  await friend.reload();
  await expect(myPacks(friend)).toContainText('Анина вечеринка');
  await friend.getByRole('button', { name: 'Добавить по коду' }).click();
  await field.fill(code);
  await friend.getByRole('button', { name: 'Найти' }).click();
  await expect(friend.getByText('Пака с таким кодом нет')).toBeVisible();
});
