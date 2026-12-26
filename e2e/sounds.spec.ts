import { expect, type Page } from '@playwright/test';
import { openPhone, peekCard, test, typeName } from './phones';

/** What the phone has played and buzzed so far. */
const heard = (page: Page) => page.evaluate(() => (window as unknown as { heard: string[] }).heard);

/** Writes down every tone and every buzz of the page. */
function listen(page: Page) {
  return page.addInitScript(() => {
    const list: string[] = [];
    Object.assign(window, { heard: list });
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (when) {
      list.push(`${this.frequency.value} Hz`);
      start.call(this, when);
    };
    navigator.vibrate = (pattern) => {
      list.push(`buzz ${String(pattern)}`);
      return true;
    };
  });
}

test('everyone hears the same, the spy too; only the player asked hears their turn', async ({ browser }) => {
  const phones = await Promise.all(['Миша', 'Аня', 'Олег', 'Ира'].map((name) => openPhone(browser, name)));
  for (const { page } of phones) await listen(page);
  const [host, , , quiet] = phones;
  await host!.page.goto('/spy');
  await typeName(host!.page, host!.name);
  await host!.page.getByRole('button', { name: 'Создать комнату' }).click();
  await expect(host!.page).toHaveURL(/\/spy\/[A-Z]{4}$/);
  for (const { page, name } of phones.slice(1)) {
    await page.goto(host!.page.url());
    await typeName(page, name);
    await page.getByRole('button', { name: 'Войти в комнату' }).click();
    await expect(page.getByText('Настройки выбирает хост')).toBeVisible();
  }
  // Sounds are off at first. Everyone but Ира switches them on; she switches vibration off too.
  for (const { page } of phones) {
    await page.getByRole('button', { name: 'Настройки сайта' }).click();
    const sound = page.getByRole('checkbox', { name: 'Звуки' });
    await expect(sound).not.toBeChecked();
    if (page === quiet!.page) await page.getByRole('checkbox', { name: 'Вибрация' }).uncheck();
    else {
      await sound.check();
      // A sample of what it is like; after it, listen from a clean list.
      await expect.poll(() => heard(page)).toEqual(['buzz 80,60,80', '880 Hz', '1175 Hz']);
      await page.evaluate(() => void ((window as unknown as { heard: string[] }).heard.length = 0));
    }
    await page.getByRole('button', { name: 'Готово' }).click();
  }

  await host!.page.getByRole('button', { name: 'Начать раунд' }).click();
  const start = ['buzz 60', '523 Hz', '659 Hz', '784 Hz'];
  const loud = phones.filter((phone) => phone !== quiet);
  for (const { page } of loud) await expect.poll(() => heard(page)).toEqual(start);
  // Looking at the card is silent, whoever you are.
  const cards = await Promise.all(phones.map(({ page }) => peekCard(page)));
  expect(cards.filter((card) => card.isSpy)).toHaveLength(1);
  for (const { page } of loud) expect(await heard(page)).toEqual(start);

  // The turn passes to somebody loud.
  const askers = await Promise.all(phones.map(({ page }) => page.locator('.turn.me').count()));
  const asker = phones[askers.indexOf(1)]!;
  const target = loud.find((phone) => phone !== asker)!;
  await asker.page.locator('.turn-targets').getByRole('button', { name: target.name }).click();
  await expect.poll(() => heard(target.page)).toEqual([...start, 'buzz 80,60,80', '880 Hz', '1175 Hz']);
  for (const phone of loud) if (phone !== target) expect(await heard(phone.page)).toEqual(start);

  await host!.page.getByRole('button', { name: 'Закончить раунд' }).click();
  for (const { page } of loud) {
    await expect.poll(async () => (await heard(page)).slice(-5)).toEqual(['buzz 120', '523 Hz', '784 Hz', '659 Hz', '1047 Hz']);
  }
  expect(await heard(quiet!.page)).toEqual([]);
});

test('no switch where the phone cannot vibrate; the choice is remembered', async ({ page }) => {
  await page.addInitScript(() => {
    delete (Navigator.prototype as { vibrate?: unknown }).vibrate;
  });
  await page.goto('/spy');
  await page.getByRole('button', { name: 'Настройки сайта' }).click();
  const sound = page.getByRole('checkbox', { name: 'Звуки' });
  await expect(sound).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Вибрация' })).toHaveCount(0);
  await sound.check();
  await page.reload();
  await page.getByRole('button', { name: 'Настройки сайта' }).click();
  await expect(sound).toBeChecked();
});
