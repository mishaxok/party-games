import { expect, type Browser, type Page } from '@playwright/test';
import { openPhone, test, typeName, type Phone } from './phones';

// "Повтори лицо" on several phones: selfies, one of the players without, the vote, the best face.

const choice = (page: Page) => page.locator('.choice-list button');
const onAll = (phones: Phone[], check: (page: Page) => Promise<void>) => Promise.all(phones.map(({ page }) => check(page)));

async function gather(browser: Browser): Promise<Phone[]> {
  const phones = await Promise.all(['Миша', 'Аня', 'Олег', 'Ира'].map((name) => openPhone(browser, name)));
  const [host, ...guests] = phones;
  await host!.page.goto('/who');
  await typeName(host!.page, host!.name);
  await host!.page.getByRole('button', { name: 'Создать комнату' }).click();
  await expect(host!.page).toHaveURL(/\/who\/[A-Z]{4}$/);
  for (const guest of guests) {
    await guest.page.goto(host!.page.url());
    await typeName(guest.page, guest.name);
    await guest.page.getByRole('button', { name: 'Войти в комнату' }).click();
    await expect(guest.page.getByText('Настройки выбирает хост')).toBeVisible();
  }
  return phones;
}

/** What the camera app would give back: a picture of one colour, bigger than the site sends. */
async function takePhoto(page: Page, colour: string) {
  const base64 = await page.evaluate((fill) => {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [900, 1200];
    const pen = canvas.getContext('2d')!;
    pen.fillStyle = fill;
    pen.fillRect(0, 0, 900, 1200);
    return canvas.toDataURL('image/jpeg').split(',')[1]!;
  }, colour);
  await page.locator('input[type=file]').setInputFiles({ name: 'selfie.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(base64, 'base64') });
}

/** The colour in the middle of a photo on the screen: 'red', 'green', 'blue' or '' while it is empty. */
const colourOf = (page: Page, label: string) =>
  page.getByRole('img', { name: label, exact: true }).evaluate((canvas: HTMLCanvasElement) => {
    const [r, g, b, a] = canvas.getContext('2d')!.getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data;
    if (!a) return '';
    return r! > 200 ? 'red' : g! > 100 ? 'green' : b! > 200 ? 'blue' : 'other';
  });

test('make this face: selfies, one plays without, a reload, the vote, the best face', async ({ browser }) => {
  test.setTimeout(90_000);
  const phones = await gather(browser);
  const [host, guest, third, shy] = phones;
  const setting = (name: string) => host!.page.getByRole('radiogroup', { name });
  const next = host!.page.getByRole('button', { name: 'Дальше' });

  await host!.page.getByRole('radio', { name: 'Короткая' }).click();
  await expect(setting('Камера')).toHaveCount(0); // a short trip has no such card
  await host!.page.getByRole('radio', { name: 'Обычная' }).click();
  await expect(setting('Камера').getByRole('radio', { name: 'Есть' })).toBeChecked();
  await setting('Камера').getByRole('radio', { name: 'Нет' }).click();
  await expect(guest!.page.getByText('Камера: Нет')).toBeVisible();
  await setting('Камера').getByRole('radio', { name: 'Есть' }).click();
  await expect(guest!.page.getByText('Камера: Есть')).toBeVisible();
  for (const other of ['Чей факт?', 'Битвы шуток', 'Правда о герое', 'Правда или бред']) await setting(other).getByRole('radio', { name: 'Нет' }).click();
  await host!.page.getByRole('button', { name: 'Поехали!' }).click();

  // To the second stop, and through its questions.
  for (const [stop, total] of [[1, 5], [2, 6]] as const) {
    await onAll(phones, (page) => expect(page.getByText(`Остановка ${stop} из 4`)).toBeVisible());
    await next.click();
    for (let card = 1; card <= 5; card++) {
      await onAll(phones, async (page) => {
        await expect(page.getByText(`Вопрос ${card} из ${total}`)).toBeVisible();
        await choice(page).first().click();
      });
      await next.click();
    }
    if (stop === 1) await next.click(); // the table
  }

  await onAll(phones, (page) => expect(page.getByText('Вопрос 6 из 6')).toBeVisible());
  await expect(guest!.page.locator('.mimic-face')).toHaveText(/\S/);
  await expect(guest!.page.getByText('Фото увидят только игроки этой комнаты')).toBeVisible();
  const send = (page: Page) => page.getByRole('button', { name: 'Отправить' }).click();
  await shy!.page.getByRole('button', { name: 'Без фото' }).click();
  await expect(shy!.page.getByText('Ты без фото')).toBeVisible();

  // Taken anew before it is sent; after a reload the sent one is still there.
  await takePhoto(guest!.page, 'red');
  await expect.poll(() => colourOf(guest!.page, 'Твоё фото')).toBe('red');
  await takePhoto(guest!.page, 'green');
  await expect.poll(() => colourOf(guest!.page, 'Твоё фото')).toBe('green');
  await expect(guest!.page.getByRole('button', { name: 'Отправить' })).toBeInViewport({ ratio: 1 });
  await send(guest!.page);
  await expect(guest!.page.getByText('Фото отправлено')).toBeVisible();
  await guest!.page.reload();
  await expect.poll(() => colourOf(guest!.page, 'Твоё фото')).toBe('green');
  await expect(host!.page.getByText('Ответили: 2 из 4')).toBeVisible();

  // Nobody else has been told of it: neither its id, nor who plays without a photo.
  const mine = guest!.frames.join('').match(/"entry":\{"photo":"([^"]+)"/)![1]!;
  for (const { frames } of [host!, third!, shy!]) expect(frames.join('')).not.toContain(mine);
  for (const { frames } of [host!, guest!, third!]) expect(frames.join('')).not.toContain('"skipped":true');

  await takePhoto(host!.page, 'red');
  await send(host!.page);
  await expect(host!.page.getByText('Ответили: 3 из 4')).toBeVisible();
  await takePhoto(third!.page, 'blue');
  await send(third!.page);

  // All the photos are on every phone, each under its name.
  const tile = (page: Page, name: string) => page.locator('.photo-list li').filter({ has: page.getByRole('img', { name, exact: true }) });
  await onAll(phones, async (page) => {
    await expect(page.locator('.photo-list li')).toHaveCount(3);
    for (const [name, colour] of [['Миша', 'red'], ['Аня', 'green'], ['Олег', 'blue']] as const) await expect.poll(() => colourOf(page, name)).toBe(colour);
  });
  await expect(tile(guest!.page, 'Аня').getByRole('button')).toBeDisabled();
  await expect(tile(guest!.page, 'Аня')).toContainText('твоё');

  // A tap on the photo itself is a vote, and it can be changed.
  const vote = async (page: Page, name: string) => {
    await tile(page, name).click({ position: { x: 60, y: 60 } });
    await expect(tile(page, name).getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  };
  await vote(shy!.page, 'Миша');
  await vote(shy!.page, 'Аня');
  await vote(guest!.page, 'Олег');
  await vote(third!.page, 'Аня');
  await tile(host!.page, 'Аня').click({ position: { x: 60, y: 60 } });

  await onAll(phones, async (page) => {
    await expect(page.locator('.photo-list .leader')).toHaveCount(1);
    await expect(page.locator('.photo-list .leader')).toContainText('3 голоса');
    await expect(page.locator('.photo-list li').first()).toContainText('Аня');
    await expect(page.locator('.photo-list .leader .chip')).toHaveCount(3);
    await expect.poll(() => colourOf(page, 'Аня')).toBe('green');
  });
  // 750 × 3/4 × 3 photos.
  await expect(guest!.page.getByText('Твои очки: +1700')).toBeVisible();
  await expect(shy!.page.getByText('Твои очки: 0')).toBeVisible();

  // Whoever leaves takes the photo along.
  await guest!.page.getByRole('button', { name: 'Выйти из комнаты' }).click();
  await expect(host!.page.getByText('Фото больше нет')).toBeVisible();
  await expect(host!.page.getByRole('img', { name: 'Аня', exact: true })).toHaveCount(0);
  await next.click();
  await expect(host!.page.getByText('Остановка позади')).toBeVisible();
});
