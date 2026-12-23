import { expect, type Page } from '@playwright/test';
import { openPhone, skipRules, test, typeName } from './phones';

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
  await skipRules(host.page);
  await typeName(host.page, host.name);
  await host.page.getByRole('button', { name: 'Создать комнату' }).click();
  await expect(host.page).toHaveURL(/\/spy\/[A-Z]{4}$/);
  const code = host.page.url().slice(-4);
  for (const guest of phones.slice(1)) {
    await guest.page.goto(`/spy/${code}`);
    await skipRules(guest.page);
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
