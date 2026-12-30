import { expect, type Page } from '@playwright/test';
import { gatherInRoom, openPhone, peekCards, playerRow, test, typeName } from './phones';

// Two games in one room: the host chooses in the lobby, the code and the players stay.

const NAMES = ['Миша', 'Аня', 'Олег'];
const picker = (page: Page) => page.getByRole('radiogroup', { name: 'Во что играем' });

test('"Spy", then "Кто из нас?", then "Spy" again: the same room, the settings are back', async ({ browser }) => {
  test.slow(); // a round and a whole trip
  const phones = await Promise.all(NAMES.map((name) => openPhone(browser, name)));
  const [host, guest] = phones.map(({ page }) => page) as [Page, Page, Page];
  const onAll = (check: (page: Page) => Promise<void>) => Promise.all(phones.map(({ page }) => check(page)));
  await gatherInRoom(phones);
  const code = host.url().slice(-4);

  /** Everybody sees this game in the same room. */
  const plays = (path: string, title: string) =>
    onAll(async (page) => {
      await expect(page).toHaveURL(new RegExp(`/${path}/${code}$`));
      await expect(page).toHaveTitle(`${title} · ${code}`);
      await expect(page.locator('.link-text')).toHaveText(new RegExp(`/${path}/${code}$`)); // the QR code is made of it too
      for (const name of NAMES) await expect(playerRow(page, name)).toBeVisible();
      await expect(playerRow(page, 'Миша').getByTitle('Хост', { exact: true })).toBeVisible();
    });

  // Only the host chooses.
  await expect(picker(host).getByRole('radio', { name: 'Шпион' })).toBeChecked();
  await expect(picker(guest)).toHaveCount(0);
  await expect(guest.getByText('Во что играем: Шпион')).toBeVisible();

  // A round of "Spy" with settings of its own.
  await host.getByRole('radio', { name: '6 мин' }).click();
  await host.getByRole('button', { name: 'Начать раунд' }).click();
  expect((await peekCards(phones)).size).toBe(3);
  await host.getByRole('button', { name: 'Закончить раунд без решения' }).click();
  await onAll((page) => expect(page.getByText('Шпион победил')).toBeVisible());
  await host.getByRole('button', { name: /^В лобби/ }).click();

  await picker(host).getByRole('radio', { name: 'Кто из нас?' }).click();
  await plays('who', 'Кто из нас?');
  await expect(guest.getByText('Во что играем: Кто из нас?')).toBeVisible();
  await expect(picker(host).getByRole('radio', { name: 'Кто из нас?' })).toBeChecked();
  await guest.reload();
  await expect(guest.getByText('Во что играем: Кто из нас?')).toBeVisible();

  // The shortest trip there is, to its results.
  await host.getByRole('radio', { name: 'Короткая' }).click();
  for (const name of ['Битвы шуток', 'Правда о герое', 'Чей факт?', 'Правда или бред', 'Финал']) {
    const setting = host.getByRole('radiogroup', { name, exact: true });
    if (await setting.count()) await setting.getByRole('radio', { name: 'Нет' }).click();
  }
  await host.getByRole('button', { name: 'Поехали!' }).click();
  const results = host.getByText('Итоги поездки');
  const next = host.getByRole('button', { name: 'Дальше' });
  const answers = (page: Page) => page.locator('.choice-list button');
  await expect(async () => {
    if (await results.isVisible()) return;
    if (await next.isVisible()) await next.click({ timeout: 1000 });
    else for (const { page } of phones) await answers(page).first().click({ timeout: 1000 });
    expect(await results.isVisible()).toBe(true);
  }).toPass({ intervals: [100], timeout: 90_000 });
  await onAll((page) => expect(page.getByText('Итоги поездки')).toBeVisible());
  await host.getByRole('button', { name: /^В лобби/ }).click();

  await picker(host).getByRole('radio', { name: 'Шпион' }).click();
  await plays('spy', 'Шпион');
  await expect(host.getByRole('radio', { name: '6 мин' })).toBeChecked();

  // An old link of the other game leads here all the same.
  const late = await openPhone(browser, 'Ира');
  await late.page.goto(`/who/${code}`);
  await typeName(late.page, 'Ира');
  await late.page.getByRole('button', { name: 'Войти в комнату' }).click();
  await expect(late.page.getByText('Во что играем: Шпион')).toBeVisible();
  await expect(late.page).toHaveURL(new RegExp(`/spy/${code}$`));
  await host.getByRole('button', { name: 'Начать новый раунд' }).click(); // not the first one: that is remembered too
  expect((await peekCards([...phones, late])).size).toBe(4);
});

test('a company comes back to its last game, and each game to its settings', async ({ browser }) => {
  const [host, guest] = await Promise.all(['Миша', 'Аня'].map((name) => openPhone(browser, name)));
  const { page } = host!;
  await gatherInRoom([host!]);
  const code = page.url().slice(-4);
  await page.getByRole('radio', { name: '6 мин' }).click();
  await page.getByRole('button', { name: 'Закрепить комнату' }).click();
  await page.getByLabel('Название компании').fill('Пятничные');
  await page.getByRole('button', { name: /^Закрепить/ }).click();
  await expect(page.locator('.company-name')).toContainText('Пятничные');

  await picker(page).getByRole('radio', { name: 'Кто из нас?' }).click();
  await expect(page).toHaveURL(new RegExp(`/who/${code}$`));
  await expect(page.locator('.company-name')).toContainText('Пятничные');
  await page.getByRole('radio', { name: 'Короткая' }).click();
  await expect(page.getByRole('radio', { name: 'Короткая' })).toBeChecked();
  await page.getByRole('button', { name: 'Выйти из комнаты' }).click();

  // The room is closed. A friend opens it by the first link there was, the one of "Spy".
  const friend = guest!.page;
  await friend.goto(`/spy/${code}`);
  await typeName(friend, 'Аня');
  await friend.getByRole('button', { name: 'Войти в комнату' }).click();
  await expect(friend).toHaveURL(new RegExp(`/who/${code}$`));
  await expect(friend.locator('.company-name')).toContainText('Пятничные');
  await expect(picker(friend).getByRole('radio', { name: 'Кто из нас?' })).toBeChecked();
  await expect(friend.getByRole('radio', { name: 'Короткая' })).toBeChecked();

  await picker(friend).getByRole('radio', { name: 'Шпион' }).click();
  await expect(friend).toHaveURL(new RegExp(`/spy/${code}$`));
  await expect(friend.getByRole('radio', { name: '6 мин' })).toBeChecked();
});
