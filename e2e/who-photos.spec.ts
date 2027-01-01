import { expect, type Browser, type Locator, type Page } from '@playwright/test';
import { openPhone, test, typeName, type Phone } from './phones';

// Selfies and drawings on several phones: "Повтори лицо", "Дорисуй друга" and "Растяни лицо" on a trip, and the final "По кругу".

const choice = (page: Page) => page.locator('.choice-list button');
const onAll = (phones: Phone[], check: (page: Page) => Promise<void>) => Promise.all(phones.map(({ page }) => check(page)));

async function gather(browser: Browser, names: string[]): Promise<Phone[]> {
  const phones = await Promise.all(names.map((name) => openPhone(browser, name)));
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

/** What the camera app would give back: a picture of one colour, maybe with another right half, bigger than the site sends. */
async function takePhoto(page: Page, colour: string, right = colour) {
  const base64 = await page.evaluate(([fill, other]) => {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [900, 1200];
    const pen = canvas.getContext('2d')!;
    pen.fillStyle = fill!;
    pen.fillRect(0, 0, 900, 1200);
    pen.fillStyle = other!;
    pen.fillRect(450, 0, 450, 1200);
    return canvas.toDataURL('image/jpeg').split(',')[1]!;
  }, [colour, right]);
  await page.locator('input[type=file]').setInputFiles({ name: 'selfie.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(base64, 'base64') });
}

/** The colour in the middle of a photo on the screen: 'red', 'green', 'blue' or '' while it is empty. */
const colourOf = (page: Page, label: string) =>
  page.getByRole('img', { name: label, exact: true }).evaluate((canvas: HTMLCanvasElement) => {
    const [r, g, b, a] = canvas.getContext('2d')!.getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data;
    if (!a) return '';
    return r! > 200 ? 'red' : g! > 100 ? 'green' : b! > 200 ? 'blue' : 'other';
  });

type Kind = 'mimic' | 'doodle' | 'warp';
const nextButton = (page: Page) => page.getByRole('button', { name: 'Дальше' });

/** A long trip with no special cards and no final: two of the cards with a camera, at the second and the fourth stop. */
async function setOff(phones: Phone[]): Promise<void> {
  const [host, guest] = phones;
  const setting = (name: string) => host!.page.getByRole('radiogroup', { name });
  await host!.page.getByRole('radio', { name: 'Короткая' }).click();
  await expect(setting('Камера')).toHaveCount(0); // a short trip has no such card
  await host!.page.getByRole('radio', { name: 'Длинная' }).click();
  await expect(setting('Камера').getByRole('radio', { name: 'Есть' })).toBeChecked();
  await setting('Камера').getByRole('radio', { name: 'Нет' }).click();
  await expect(guest!.page.getByText('Камера: Нет')).toBeVisible();
  await setting('Камера').getByRole('radio', { name: 'Есть' }).click();
  await expect(guest!.page.getByText('Камера: Есть')).toBeVisible();
  for (const other of ['Чей факт?', 'Битвы шуток', 'Правда о герое', 'Правда или бред', 'Чужими словами', 'Вырвано из контекста']) {
    const off = setting(other).getByRole('radio', { name: 'Нет' });
    if (await off.count()) await off.click(); // three players have fewer of them
  }
  await setting('Финал').getByRole('radio', { name: 'Нет' }).click();
  await host!.page.getByRole('button', { name: 'Поехали!' }).click();
}

/** Every question of a stop, then its card with a camera, if it has one. Returns which. */
async function rideStop(phones: Phone[], stop: number, stops: number, play: Record<Kind, () => Promise<void>>): Promise<Kind | null> {
  const next = nextButton(phones[0]!.page);
  const total = stop === 2 || (stop === 4 && stops === 6) ? 6 : 5;
  await onAll(phones, (page) => expect(page.getByText(`Остановка ${stop} из ${stops}`)).toBeVisible());
  await next.click();
  for (let card = 1; card <= 5; card++) {
    await onAll(phones, async (page) => {
      await expect(page.getByText(`Вопрос ${card} из ${total}`)).toBeVisible();
      await choice(page).first().click();
    });
    await next.click();
  }
  let kind: Kind | null = null;
  if (total === 6) {
    await onAll(phones, (page) => expect(page.getByText('Вопрос 6 из 6')).toBeVisible());
    const { page } = phones[0]!;
    kind = (await page.locator('.mimic-face').count()) ? 'mimic' : (await page.getByText('сейчас ты будешь его растягивать').count()) ? 'warp' : 'doodle';
    await play[kind]();
    await next.click();
  }
  await expect(phones[0]!.page.getByText('Остановка позади')).toBeVisible();
  return kind;
}

/** A long trip up to its second card with a camera. */
async function rideTo(phones: Phone[], play: Record<Kind, () => Promise<void>>): Promise<Kind[]> {
  const played: Kind[] = [];
  for (const stop of [1, 2, 3, 4]) {
    const kind = await rideStop(phones, stop, 6, play);
    if (kind) played.push(kind);
    if (stop < 4) await nextButton(phones[0]!.page).click();
  }
  expect(new Set(played).size).toBe(2);
  return played;
}

const send = (page: Page) => page.getByRole('button', { name: 'Отправить' }).click();
const canvasOf = (page: Page) => page.getByRole('img', { name: 'Холст' });
/** Across the picture, this far from its top (0…1). */
async function drawLine(page: Page, height: number): Promise<void> {
  const box = (await canvasOf(page).boundingBox())!;
  const y = box.y + box.height * height;
  await page.mouse.move(box.x + box.width * 0.1, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, y, { steps: 5 });
  await page.mouse.move(box.x + box.width * 0.9, y, { steps: 5 });
  await page.mouse.up();
}
/** Is there a red line this far from the top, in the middle? Nothing of the photos here is such a red. */
const hasLine = (canvas: Locator, height: number) =>
  canvas.evaluate((element, share) => {
    const { width, height: rows } = element as HTMLCanvasElement;
    const [r, g, b] = (element as HTMLCanvasElement).getContext('2d')!.getImageData(width >> 1, Math.round(rows * share), 1, 1).data;
    return r === 0xe5 && g === 0x39 && b === 0x35;
  }, height);

async function playMimic(phones: Phone[]): Promise<void> {
  const [host, guest, third, shy] = phones;
  await expect(guest!.page.locator('.mimic-face')).toHaveText(/\S/);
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

  // Whoever leaves takes the photo along. The others go on without them.
  await guest!.page.getByRole('button', { name: 'Выйти из комнаты' }).click();
  await expect(host!.page.getByText('Фото больше нет')).toBeVisible();
  await expect(host!.page.getByRole('img', { name: 'Аня', exact: true })).toHaveCount(0);
  phones.splice(1, 1);
}

/** Everybody draws a line at a height of their own. */
const HEIGHTS = [0.2, 0.4, 0.6, 0.8];

async function playDoodle(phones: Phone[]): Promise<void> {
  const isHero = await Promise.all(phones.map(({ page }) => page.getByRole('button', { name: 'Сделать фото' }).isVisible()));
  expect(isHero.filter(Boolean)).toHaveLength(1);
  const hero = phones[isHero.indexOf(true)]!;
  const friends = phones.filter((phone) => phone !== hero);
  await onAll(friends, (page) => expect(page.getByText(`${hero.name} готовит селфи`)).toBeVisible());
  await takePhoto(hero.page, 'green');
  await send(hero.page);
  await onAll(phones, async (page) => {
    await expect.poll(() => colourOf(page, 'Холст')).toBe('green');
    await expect(page.getByRole('button', { name: 'Готово' })).toBeDisabled();
  });

  // A reload in the middle: the draft is there.
  const [first] = friends;
  await drawLine(first!.page, HEIGHTS[phones.indexOf(first!)]!);
  await expect(first!.page.getByRole('button', { name: 'Готово' })).toBeInViewport({ ratio: 1 });
  await expect.poll(() => hasLine(canvasOf(first!.page), HEIGHTS[phones.indexOf(first!)]!)).toBe(true);
  await first!.page.waitForTimeout(1500); // a draft leaves once a second
  await first!.page.reload();
  await expect.poll(() => hasLine(canvasOf(first!.page), HEIGHTS[phones.indexOf(first!)]!)).toBe(true);

  for (const [i, phone] of phones.entries()) {
    if (phone !== first) await drawLine(phone.page, HEIGHTS[i]!);
    await phone.page.getByRole('button', { name: 'Готово' }).click();
    if (i < phones.length - 1) await expect(phone.page.getByText('Рисунок отправлен')).toBeVisible();
  }

  // The same drawings on all the phones, without the authors; one's own can't be chosen.
  const tiles = (page: Page) => page.locator('.photo-list li');
  await onAll(phones, async (page) => {
    await expect(tiles(page)).toHaveCount(phones.length);
    await expect(tiles(page).filter({ hasText: 'твой' })).toHaveCount(1);
    await expect(tiles(page).filter({ hasText: 'твой' }).getByRole('button')).toBeDisabled();
    for (const { name } of phones) await expect(page.locator('.photo-list')).not.toContainText(name);
  });
  const withLine = async (page: Page, height: number) => {
    for (let i = 0; i < phones.length; i++) if (await hasLine(tiles(page).nth(i).locator('canvas'), height)) return i;
    return -1;
  };
  const best = HEIGHTS[phones.indexOf(hero)]!;
  for (const { page, name } of friends) {
    await expect.poll(() => withLine(page, best)).not.toBe(-1);
    const tile = tiles(page).nth(await withLine(page, best));
    await tile.click({ position: { x: 60, y: 60 } });
    if (name !== friends.at(-1)!.name) await expect(tile.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  }
  await tiles(hero.page).filter({ hasNotText: 'твой' }).first().click({ position: { x: 60, y: 60 } });

  await onAll(phones, async (page) => {
    await expect(page.locator('.photo-list .leader')).toHaveCount(1);
    await expect(page.locator('.photo-list .leader')).toContainText(hero.name);
    await expect(page.locator('.photo-list .leader')).toContainText(`${friends.length} голоса`);
    await expect.poll(() => hasLine(page.locator('.photo-list .leader canvas'), best)).toBe(true);
  });
  // 750 × the share of the votes × the drawings: all of them but the hero's own.
  await expect(hero.page.getByText(`Твои очки: +${750 * friends.length}`)).toBeVisible();
}

/** Is it red this far from the left, in the middle of the height? */
const isRedAt = (canvas: Locator, x: number) =>
  canvas.evaluate((element, share) => {
    const { width, height } = element as HTMLCanvasElement;
    const [r, , b] = (element as HTMLCanvasElement).getContext('2d')!.getImageData(Math.round(width * share), height >> 1, 1, 1).data;
    return r! > 200 && b! < 60;
  }, x);
/** With the finger down for a moment: across the picture, or on one place if `from` is `to`. */
async function touch(page: Page, from: number, to: number): Promise<void> {
  const box = (await canvasOf(page).boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * from, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * to, y, { steps: 8 });
  await page.waitForTimeout(300);
  await page.mouse.up();
}

async function playWarp(phones: Phone[]): Promise<void> {
  const [host, ...others] = phones;
  const shy = others.at(-1)!;
  await takePhoto(host!.page, 'red', 'blue');
  await send(host!.page);
  await expect(host!.page.getByText('Фото отправлено')).toBeVisible();
  for (const { page } of others) {
    if (page === shy.page) await page.getByRole('button', { name: 'Без фото' }).click();
    else {
      await takePhoto(page, 'green');
      await send(page);
    }
  }

  const ready = (page: Page) => page.getByRole('button', { name: 'Готово' });
  await onAll(phones, async (page) => {
    await expect(canvasOf(page)).toHaveAttribute('height', '720');
    await expect(ready(page)).toBeDisabled();
  });
  // The red half goes to the right with the finger; "back to normal" and "undo"; a reload in the middle.
  const { page } = host!;
  await expect.poll(() => isRedAt(canvasOf(page), 0.4)).toBe(true);
  expect(await isRedAt(canvasOf(page), 0.55)).toBe(false);
  await touch(page, 0.45, 0.65);
  await expect.poll(() => isRedAt(canvasOf(page), 0.55)).toBe(true);
  await page.getByRole('button', { name: 'Вернуть как было' }).click();
  await expect.poll(() => isRedAt(canvasOf(page), 0.55)).toBe(false);
  await page.getByRole('button', { name: 'Отменить' }).click();
  await expect.poll(() => isRedAt(canvasOf(page), 0.55)).toBe(true);
  await page.waitForTimeout(1500); // a draft leaves once a second
  await page.reload();
  await expect.poll(() => isRedAt(canvasOf(page), 0.55)).toBe(true);

  for (const [i, phone] of phones.entries()) {
    if (i > 0) {
      await phone.page.getByRole('button', { name: i === 1 ? 'Раздуть' : 'Закрутить' }).click();
      await touch(phone.page, 0.4, 0.4);
    }
    // In sight without scrolling, and not behind the bar below.
    const [button, bar] = [(await ready(phone.page).boundingBox())!, (await phone.page.locator('.action-bar').boundingBox())!];
    expect(button.y + button.height).toBeLessThanOrEqual(bar.y);
    await ready(phone.page).click();
    if (i < phones.length - 1) await expect(phone.page.getByText('Лицо отправлено')).toBeVisible();
  }

  // The same faces on all the phones, under their names.
  const tile = (on: Page, name: string) => on.locator('.photo-list li').filter({ has: on.getByRole('img', { name, exact: true }) });
  await onAll(phones, async (on) => {
    await expect(on.locator('.photo-list canvas')).toHaveCount(phones.length);
    await expect.poll(() => isRedAt(tile(on, host!.name).locator('canvas'), 0.55)).toBe(true);
  });
  await expect(tile(page, host!.name).getByRole('button')).toBeDisabled();
  for (const phone of others) await tile(phone.page, host!.name).click({ position: { x: 60, y: 60 } });
  await tile(page, others[0]!.name).click({ position: { x: 60, y: 60 } });
  await onAll(phones, async (on) => {
    await expect(on.locator('.photo-list .leader')).toHaveCount(1);
    await expect(on.locator('.photo-list .leader')).toContainText(host!.name);
    await expect.poll(() => isRedAt(on.locator('.photo-list .leader canvas'), 0.55)).toBe(true);
  });
  await expect(page.getByText(`Твои очки: +${750 * others.length}`)).toBeVisible();
}

test('all the cards with a camera on two trips: the votes, reloads, the best ones', async ({ browser }) => {
  test.setTimeout(180_000);
  const phones = await gather(browser, ['Миша', 'Аня', 'Олег', 'Ира']); // one of them leaves on the way
  await setOff(phones);
  // Said until the first photo of this phone, so surely at the first of the cards.
  let said = false;
  const first = async (play: (phones: Phone[]) => Promise<void>) => {
    const note = async () => (await Promise.all(phones.map(({ page }) => page.getByText('Фото увидят только игроки этой комнаты').count()))).some(Boolean);
    if (!said) await expect.poll(note).toBe(true);
    said = true;
    await play(phones);
  };
  const play = { mimic: () => first(playMimic), doodle: () => first(playDoodle), warp: () => first(playWarp) };
  const played = await rideTo(phones, play);
  const { page } = phones[0]!;
  const next = nextButton(page);
  for (const stop of [5, 6]) {
    await next.click();
    await rideStop(phones, stop, 6, play);
  }
  await next.click();

  // The next trip of this room, a normal one, has the card that is still new to it.
  await page.getByRole('button', { name: 'В лобби' }).click();
  await page.getByRole('radio', { name: 'Обычная' }).click();
  await page.getByRole('button', { name: 'Новая поездка' }).click();
  await rideStop(phones, 1, 4, play);
  await next.click();
  played.push((await rideStop(phones, 2, 4, play))!);
  expect(played.sort()).toEqual(['doodle', 'mimic', 'warp']);
});

test('without a single photo: no faces to choose from, and the drawings are on the animal', async ({ browser }) => {
  test.setTimeout(120_000);
  const phones = await gather(browser, ['Миша', 'Аня', 'Олег']);
  await setOff(phones);
  const skip = async (page: Page) => {
    const button = page.getByRole('button', { name: 'Без фото' });
    if (await button.isVisible()) await button.click();
  };
  await rideTo(phones, {
    mimic: async () => {
      for (const { page } of phones) await skip(page);
      await onAll(phones, (page) => expect(page.getByText('Никто не снялся')).toBeVisible());
    },
    doodle: async () => {
      for (const { page } of phones) await skip(page);
      const [host, guest, third] = phones;
      await onAll(phones, (page) => expect(canvasOf(page)).toHaveAttribute('width', '1080'));
      await drawLine(host!.page, 0.1);
      await host!.page.getByRole('button', { name: 'Готово' }).click();
      // Changed their mind: erased, brought back, sent.
      await drawLine(guest!.page, 0.9);
      await guest!.page.getByRole('button', { name: 'Стереть всё' }).click();
      await expect(guest!.page.getByRole('button', { name: 'Готово' })).toBeDisabled();
      await guest!.page.getByRole('button', { name: 'Отменить' }).click();
      await guest!.page.getByRole('button', { name: 'Готово' }).click();
      await expect(guest!.page.getByText('Рисунок отправлен')).toBeVisible();
      await guest!.page.getByRole('button', { name: 'Изменить' }).click();
      await expect(host!.page.getByText('Ответили: 1 из 3')).toBeVisible();
      await guest!.page.getByRole('button', { name: 'Готово' }).click();
      await drawLine(third!.page, 0.5);
      await third!.page.getByRole('button', { name: 'Готово' }).click();
      await onAll(phones, async (page) => {
        await expect(page.locator('.photo-list canvas')).toHaveCount(3);
        await page.locator('.photo-list li').filter({ hasNotText: 'твой' }).first().click({ position: { x: 60, y: 60 } });
      });
      await onAll(phones, (page) => expect(page.getByText('Твои очки:')).toBeVisible());
    },
    warp: async () => {
      for (const { page } of phones) await skip(page);
      for (const { page } of phones) {
        await expect(canvasOf(page)).toHaveAttribute('width', '720');
        await touch(page, 0.4, 0.7);
        await page.getByRole('button', { name: 'Готово' }).click();
      }
      await onAll(phones, async (page) => {
        await expect(page.locator('.photo-list canvas')).toHaveCount(3);
        await page.locator('.photo-list li').filter({ hasNotText: 'твоё' }).first().click({ position: { x: 60, y: 60 } });
      });
      await onAll(phones, (page) => expect(page.getByText('Твои очки:')).toBeVisible());
    },
  });
});

/** A short trip with questions only, and the final "pass it on" after it. */
async function rideToPassItOn(phones: Phone[]): Promise<void> {
  const [host, guest] = phones;
  const setting = (name: string) => host!.page.getByRole('radiogroup', { name });
  await host!.page.getByRole('radio', { name: 'Короткая' }).click();
  await setting('Финал').getByRole('radio', { name: 'По кругу' }).click();
  await expect(guest!.page.getByText('Финал: По кругу')).toBeVisible();
  // Without the camera it is the other final, and both the host and the guests are told so.
  await setting('Камера').getByRole('radio', { name: 'Нет' }).click();
  await expect(host!.page.getByText('Для «По кругу» нужна камера')).toBeVisible();
  await expect(guest!.page.getByText('Финал: Две правды и ложь')).toBeVisible();
  await setting('Камера').getByRole('radio', { name: 'Есть' }).click();
  await expect(guest!.page.getByText('Финал: По кругу')).toBeVisible();
  for (const other of ['Чей факт?', 'Битвы шуток', 'Правда о герое']) {
    const off = setting(other).getByRole('radio', { name: 'Нет' });
    if (await off.count()) await off.click();
  }
  await host!.page.getByRole('button', { name: 'Поехали!' }).click();
  const next = nextButton(host!.page);
  for (const stop of [1, 2]) {
    await onAll(phones, (page) => expect(page.getByText(`Остановка ${stop} из 2`)).toBeVisible());
    await next.click();
    for (let card = 1; card <= 5; card++) {
      await onAll(phones, async (page) => {
        await expect(page.getByText(`Вопрос ${card} из 5`)).toBeVisible();
        await choice(page).first().click();
      });
      await next.click();
    }
    await expect(host!.page.getByText('Остановка позади')).toBeVisible();
    await next.click();
  }
  await onAll(phones, (page) => expect(page.getByRole('heading', { name: 'По кругу' })).toBeVisible());
  await next.click();
}

test('the final "pass it on": selfies, three passes with a reload, three votes, the portraits in the results', async ({ browser }) => {
  test.setTimeout(120_000);
  const phones = await gather(browser, ['Миша', 'Аня', 'Олег', 'Ира']);
  const [host, guest, third, shy] = phones;
  await rideToPassItOn(phones);
  await takePhoto(host!.page, 'red');
  await send(host!.page);
  await takePhoto(guest!.page, 'green');
  await send(guest!.page);
  await takePhoto(third!.page, 'blue');
  await send(third!.page);
  await shy!.page.getByRole('button', { name: 'Без фото' }).click();

  const ready = (page: Page) => page.getByRole('button', { name: 'Готово' });
  const ownerOn = (page: Page) => page.getByText(/^Портрет: /).innerText();
  const seen = new Map(phones.map(({ name }) => [name, new Set<string>()]));
  const PASSES = [['головной убор', 0.15], ['питомца', 0.5], ['фон', 0.85]] as const;
  for (const [pass, [task, height]] of PASSES.entries()) {
    await onAll(phones, async (page) => {
      await expect(page.getByText(`Нарисуй ${task}`)).toBeVisible();
      await expect(canvasOf(page)).toBeVisible();
    });
    for (const { page, name } of phones) {
      const owner = await ownerOn(page);
      expect(owner).not.toContain(name); // four players: never one's own
      seen.get(name)!.add(owner);
      // What was drawn before is there, and can't be erased.
      for (const [, before] of PASSES.slice(0, pass)) await expect.poll(() => hasLine(canvasOf(page), before)).toBe(true);
      await expect(page.getByRole('button', { name: 'Стереть всё' })).toBeDisabled();
      await expect(ready(page)).toBeDisabled();
    }
    for (const [i, { page }] of phones.entries()) {
      await drawLine(page, height);
      if (i === 0 && pass === 1) {
        await page.waitForTimeout(1500); // a draft leaves once a second
        await page.reload();
        await expect.poll(() => hasLine(canvasOf(page), height)).toBe(true);
        await expect.poll(() => hasLine(canvasOf(page), PASSES[0][1])).toBe(true);
        await page.getByRole('button', { name: 'Стереть всё' }).click();
        await expect.poll(() => hasLine(canvasOf(page), height)).toBe(false);
        expect(await hasLine(canvasOf(page), PASSES[0][1])).toBe(true);
        await drawLine(page, height);
      }
      // In sight without scrolling, and not behind the bar below: there are only 30 seconds.
      const [button, bar] = [(await ready(page).boundingBox())!, (await page.locator('.action-bar').boundingBox())!];
      expect(button.y + button.height).toBeLessThanOrEqual(bar.y);
      await ready(page).click();
    }
  }
  for (const owners of seen.values()) expect(owners.size).toBe(3);

  const tiles = (page: Page) => page.locator('.photo-list li');
  for (const best of ['Лучший головной убор', 'Лучший питомец', 'Лучший фон']) {
    await onAll(phones, async (page) => {
      await expect(page.getByText(best)).toBeVisible();
      await expect(tiles(page)).toHaveCount(4);
      await expect(tiles(page).filter({ hasText: 'рисунок твой' }).getByRole('button')).toBeDisabled();
      for (let i = 0; i < 4; i++) {
        for (const [, height] of PASSES) await expect.poll(() => hasLine(tiles(page).nth(i).locator('canvas'), height)).toBe(true);
      }
    });
    // The authors are a secret till everybody has voted.
    await expect(host!.page.getByText('✍️')).toHaveCount(0);
    await onAll(phones, (page) => tiles(page).filter({ hasNotText: 'рисунок твой' }).first().click({ position: { x: 60, y: 60 } }));
    await onAll(phones, async (page) => {
      await expect(page.getByText('✍️')).toHaveCount(4);
      await expect(page.getByText('Твои очки:')).toBeVisible();
    });
    await nextButton(host!.page).click();
  }

  await onAll(phones, async (page) => {
    await expect(page.getByRole('heading', { name: 'Портреты вечера' })).toBeVisible();
    await expect(tiles(page)).toHaveCount(4);
    await expect.poll(() => hasLine(page.getByRole('img', { name: 'Портрет: Аня' }), 0.5)).toBe(true);
  });
  // Whoever leaves takes the photo along: their animal stays, with the drawings on it.
  const corner = (page: Page) =>
    page.getByRole('img', { name: 'Портрет: Аня' }).evaluate((canvas: HTMLCanvasElement) => [...canvas.getContext('2d')!.getImageData(5, 5, 1, 1).data].join());
  const before = await corner(host!.page);
  await guest!.page.getByRole('button', { name: 'Выйти из комнаты' }).click();
  await expect.poll(() => corner(host!.page)).not.toBe(before);
  await expect.poll(() => hasLine(host!.page.getByRole('img', { name: 'Портрет: Аня' }), 0.5)).toBe(true);
  await host!.page.getByRole('button', { name: 'В лобби' }).click();
  await expect(host!.page.getByRole('heading', { name: 'Портреты вечера' })).toHaveCount(0);
});
