import { expect } from '@playwright/test';
import { openPhone, test, typeName } from './phones';

// "Кто из нас?" with the host's own questions: written in "Мои паки", chosen in the lobby, played first.

test('a pack of questions: made on the phone, corrected, chosen in the lobby, played first', async ({ browser }) => {
  const phones = await Promise.all(['Миша', 'Аня', 'Олег', 'Ира'].map((name) => openPhone(browser, name)));
  const [host, ...guests] = phones as [(typeof phones)[number], ...typeof phones];
  const { page } = host;

  // 1. One by one, with the signs from the buttons.
  await page.goto('/packs');
  await page.getByRole('button', { name: 'Новый пак' }).click();
  await page.getByLabel('Название пака').fill('Дачные');
  await page.getByRole('radio', { name: 'Вопросы' }).click();
  await expect(page.getByRole('button', { name: '+ Категория' })).toBeHidden(); // a hint for the spy only
  const question = page.getByLabel('Новый вопрос', { exact: true });
  await question.fill('Кто из нас сожжёт шашлык?');
  await question.press('Enter');
  await expect(question).toHaveValue('');
  await expect(question).toBeFocused();

  await question.pressSequentially('Что');
  await page.getByRole('button', { name: 'Вставить {герой}' }).click();
  await question.pressSequentially('забудет?');
  for (const option of ['Ключи', 'Мангал']) {
    await page.getByRole('button', { name: 'Вставить |' }).click();
    await question.pressSequentially(option);
  }
  await expect(question).toHaveValue('Что {герой} забудет? | Ключи | Мангал');
  await page.getByRole('button', { name: 'Добавить: новый вопрос' }).click();

  // 2. The rest from a list, one of them with a mistake.
  const votes = Array.from({ length: 12 }, (_, i) => `Кто из нас потеряет грабли номер ${i}?`);
  const heroes = Array.from({ length: 12 }, (_, i) => `Что {герой} посадит на грядке ${i}? | Укроп | Пальму`);
  await page.getByRole('button', { name: 'Вставить списком' }).click();
  await page.getByLabel('Список', { exact: true }).fill([...votes, ...heroes, 'Сосед ___ и ___'].join('\n'));
  await page.getByRole('button', { name: 'Добавить в пак' }).click();
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByText('Пропуск ___ может быть только один')).toBeVisible();
  const rows = page.getByLabel('Вопрос', { exact: true });
  await expect(rows.last()).toBeFocused();
  await rows.last().fill('Сосед копает и находит ___');
  await page.getByRole('button', { name: 'Сохранить' }).click();
  const list = page.getByRole('list', { name: 'Мои паки' });
  await expect(list).toContainText('Вопросы · 27 вопросов');

  // Opened again: the lines are what they were, and the pack can't become words.
  await page.getByRole('button', { name: 'Изменить' }).click();
  await expect(rows.nth(1)).toHaveValue('Что {герой} забудет? | Ключи | Мангал');
  await expect(page.getByRole('radio')).toHaveCount(0);

  // 3. The lobby: the host chooses, the others see the name and the size.
  await page.goto('/who');
  await typeName(page, host.name);
  await page.getByRole('button', { name: 'Создать комнату' }).click();
  await expect(page).toHaveURL(/\/who\/[A-Z]{4}$/);
  for (const guest of guests) {
    await guest.page.goto(page.url());
    await typeName(guest.page, guest.name);
    await guest.page.getByRole('button', { name: 'Войти в комнату' }).click();
    await expect(guest.page.getByText('Настройки выбирает хост')).toBeVisible();
  }
  const box = page.getByRole('list', { name: 'Свои вопросы' }).getByRole('checkbox', { name: /Дачные/ });
  for (const chosen of [true, false, true]) {
    await box.click();
    await expect(box).toBeChecked({ checked: chosen });
  }
  for (const guest of guests) await expect(guest.page.getByText('Свои вопросы: Дачные (27)')).toBeVisible();

  // Where there is nothing for them the block goes away.
  await page.getByRole('radio', { name: 'Враньё про мир' }).click();
  await expect(box).toBeHidden();
  await page.getByRole('radio', { name: 'Поездка' }).click();
  await expect(box).toBeChecked();

  // 4. The trip asks them first, and nobody has them before.
  await page.getByRole('button', { name: 'Поехали!' }).click();
  await expect(guests[0]!.page.getByRole('button', { name: /Дальше/ }).or(guests[0]!.page.getByText(/Остановка 1/)).first()).toBeVisible();
  for (const guest of guests) expect(guest.frames.join('\n')).not.toMatch(/грабли|шашлык|грядке/);
  await page.getByRole('button', { name: 'Дальше' }).click({ timeout: 20_000 });
  for (const phone of phones) await expect(phone.page.getByText(/грабли номер|сожжёт шашлык/)).toBeVisible();
});

test('nothing of one’s own yet: the lobby shows the way to the packs', async ({ page }) => {
  await page.goto('/who');
  await typeName(page, 'Миша');
  await page.getByRole('button', { name: 'Создать комнату' }).click();
  await expect(page.getByText('Своих вопросов пока нет.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Создай свой пак' })).toHaveAttribute('href', '/packs');
});
