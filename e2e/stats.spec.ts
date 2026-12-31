import { expect, type Page } from '@playwright/test';
import type { WhoCompanyStatsResponse } from '@party/shared';
import { openPhone, playShortestTrip, test, typeName } from './phones';

/** The stats link opens a new tab: the game stays open in this one. */
async function openStats(page: Page): Promise<Page> {
  const [tab] = await Promise.all([
    page.context().waitForEvent('page'),
    page.getByRole('link', { name: '📊 Статистика компании' }).click(),
  ]);
  await tab.waitForLoadState();
  return tab;
}

// A company's statistics: empty before the first round, then the numbers of the round played.
test("a company's statistics page: empty at first, then the round just played", async ({ browser }) => {
  const phones = await Promise.all(['Миша', 'Аня', 'Олег'].map((name) => openPhone(browser, name)));
  const host = phones[0]!;

  await host.page.goto('/spy');
  await typeName(host.page, host.name);
  await host.page.getByRole('button', { name: 'Создать комнату' }).click();
  await expect(host.page).toHaveURL(/\/spy\/[A-Z]{4}$/);
  const code = host.page.url().slice(-4);
  for (const guest of phones.slice(1)) {
    await guest.page.goto(`/spy/${code}`);
    await typeName(guest.page, guest.name);
    await guest.page.getByRole('button', { name: 'Войти в комнату' }).click();
    await expect(guest.page.getByText('Настройки выбирает хост')).toBeVisible();
  }

  // An ordinary room has no statistics; a company has.
  await expect(host.page.getByRole('link', { name: '📊 Статистика компании' })).toHaveCount(0);
  const company = host.page.getByRole('region', { name: 'Компания' });
  await company.getByRole('button', { name: 'Закрепить комнату' }).click();
  await company.getByLabel('Название компании').fill('Пятничные');
  await company.getByRole('button', { name: 'Закрепить', exact: true }).click();

  // Before the first round: the empty page.
  const empty = await openStats(phones[1]!.page);
  await expect(empty).toHaveURL(new RegExp(`/spy/${code}/stats$`));
  await expect(empty.getByRole('heading', { name: '📊 Пятничные' })).toBeVisible();
  await expect(empty.getByRole('heading', { name: 'Раундов пока нет' })).toBeVisible();
  await empty.close();

  // A round, ended by the host without a decision: the spy wins.
  await host.page.getByRole('button', { name: 'Начать раунд' }).click();
  await host.page.getByRole('button', { name: 'Закончить раунд без решения' }).click();
  for (const phone of phones) await expect(phone.page.getByText('Шпион победил')).toBeVisible();

  // From the results: the statistics of that round.
  const stats = await openStats(phones[2]!.page);
  const summary = stats.getByRole('region', { name: 'Итоги' });
  await expect(summary).toContainText('1раунд сыграно');
  await expect(summary).toContainText('100%побед шпиона');
  // One round is too few for the rankings by a share: they say so instead of "100%".
  await expect(stats.getByRole('region', { name: 'Лучшие шпионы' })).toContainText(
    'Пока мало данных: нужно хотя бы 3 раунда шпионом.',
  );
  await expect(stats.getByRole('region', { name: 'Сложные и лёгкие' })).toContainText('Пока мало данных');
  // Back to the game from the page.
  await expect(stats.getByRole('link', { name: `← В комнату ${code}` })).toHaveAttribute('href', `/spy/${code}`);
});

test('a code that is not a company', async ({ browser }) => {
  const { page } = await openPhone(browser, 'Миша');
  await page.goto('/spy/ZZZZ/stats');
  await expect(page.getByText('Компании с кодом ZZZZ нет')).toBeVisible();
});

test('"Кто из нас?" has a page of its own: a trip with its titles, and a switch to "Spy"', async ({ browser }) => {
  test.slow(); // a whole trip
  const phones = await Promise.all(['Миша', 'Аня', 'Олег'].map((name) => openPhone(browser, name)));
  const host = phones[0]!.page;
  await host.goto('/who');
  await typeName(host, 'Миша');
  await host.getByRole('button', { name: 'Создать комнату' }).click();
  await expect(host).toHaveURL(/\/who\/[A-Z]{4}$/);
  const code = host.url().slice(-4);
  for (const guest of phones.slice(1)) {
    await guest.page.goto(`/who/${code}`);
    await typeName(guest.page, guest.name);
    await guest.page.getByRole('button', { name: 'Войти в комнату' }).click();
    await expect(guest.page.getByText('Настройки выбирает хост')).toBeVisible();
  }
  const company = host.getByRole('region', { name: 'Компания' });
  await company.getByRole('button', { name: 'Закрепить комнату' }).click();
  await company.getByLabel('Название компании').fill('Пятничные');
  await company.getByRole('button', { name: 'Закрепить', exact: true }).click();

  const empty = await openStats(phones[1]!.page);
  await expect(empty).toHaveURL(new RegExp(`/who/${code}/stats$`));
  await expect(empty.getByRole('heading', { name: 'Партий пока нет' })).toBeVisible();
  await empty.close();

  await playShortestTrip(phones);

  // From the results, where everybody has just got a title.
  await expect(host.locator('.player-title')).toHaveCount(3);
  const stats = await openStats(host);
  const summary = stats.getByRole('region', { name: 'Итоги' });
  await expect(summary).toContainText('1партия сыграно');
  await expect(summary).toContainText('3титула получено');
  const titles = stats.getByRole('region', { name: 'Титулы за всё время' });
  for (const name of ['Миша', 'Аня', 'Олег']) await expect(titles).toContainText(name);
  await expect(titles.locator('.stats-titles li')).toHaveCount(3);
  await expect(stats.getByRole('region', { name: 'Кто кого лучше знает' })).toBeVisible();
  await expect(stats.getByRole('link', { name: `← В комнату ${code}` })).toHaveAttribute('href', `/who/${code}`);

  const games = stats.getByRole('navigation', { name: 'Игра' });
  await expect(games.getByRole('link', { name: 'Кто из нас?' })).toHaveAttribute('aria-current', 'page');
  await games.getByRole('link', { name: 'Шпион' }).click();
  await expect(stats).toHaveURL(new RegExp(`/spy/${code}/stats$`));
  await expect(stats.getByRole('heading', { name: 'Раундов пока нет' })).toBeVisible();
});

test('who knows whom: the best pairs first, the rest by a button', async ({ page }) => {
  const names = ['Аня', 'Боря', 'Вера', 'Гоша'];
  const pairs = names.flatMap((name) => names.filter((about) => about !== name).map((about) => ({ name, about })));
  const answer: WhoCompanyStatsResponse = {
    company: { code: 'ABCD', name: 'Пятничные' },
    stats: {
      trips: 5,
      players: names.map((name, i) => ({ name, trips: 5, titles: i === 0 ? [{ title: 'telepath', times: 2 }, { title: 'star', times: 1 }] : [] })),
      knowing: pairs.map((pair, i) => ({ ...pair, guesses: 20, guessed: 16 - i, accuracy: (16 - i) / 20 })),
    },
  };
  await page.route('**/api/companies/ABCD/stats/who', (route) => route.fulfill({ json: answer }));
  await page.goto('/who/ABCD/stats');

  await expect(page.getByRole('region', { name: 'Титулы за всё время' })).toContainText('🔮 Телепат ×2');
  const knowing = page.getByRole('region', { name: 'Кто кого лучше знает' });
  await expect(knowing.getByRole('listitem')).toHaveCount(10);
  await expect(knowing.getByRole('listitem').first()).toContainText('Аня → Боря80%16 из 20');
  await knowing.getByRole('button', { name: 'Показать все: 12' }).click();
  await expect(knowing.getByRole('listitem')).toHaveCount(12);
});
