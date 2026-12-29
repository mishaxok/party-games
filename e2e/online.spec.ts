import { expect, type Page } from '@playwright/test';
import { openPhone, peekCard, test, typeName, type Phone } from './phones';

// Online mode: the asker writes a question, the player asked answers, everyone reads the feed.
test('an online round: a question, an answer, the turn passes, then a vote', async ({ browser }) => {
  const phones = await Promise.all(['Миша', 'Аня', 'Олег'].map((name) => openPhone(browser, name)));
  const host = phones[0]!;
  const guests = phones.slice(1);

  await host.page.goto('/spy');
  await typeName(host.page, host.name);
  await host.page.getByRole('button', { name: 'Создать комнату' }).click();
  await expect(host.page).toHaveURL(/\/spy\/[A-Z]{4}$/);
  for (const guest of guests) {
    await guest.page.goto(host.page.url());
    await typeName(guest.page, guest.name);
    await guest.page.getByRole('button', { name: 'Войти в комнату' }).click();
    await expect(guest.page.getByText('Настройки выбирает хост')).toBeVisible();
  }

  await host.page.getByRole('radiogroup', { name: 'Как играем' }).getByRole('radio', { name: 'Онлайн' }).click();
  for (const guest of guests) await expect(guest.page.getByText('Игра: Онлайн')).toBeVisible();
  await host.page.getByRole('button', { name: 'Начать раунд' }).click();

  const panel = (page: Page) => page.getByRole('region', { name: 'Вопросы и ответы' });
  const feed = (page: Page) => panel(page).getByRole('list', { name: 'Лента' });
  for (const phone of phones) await expect(panel(phone.page)).toContainText('Вопросов пока нет');

  /** The phone that may ask now (it has the "whom to ask" choice). */
  async function asker(): Promise<Phone> {
    let found: Phone | undefined;
    await expect(async () => {
      const has = await Promise.all(phones.map((p) => p.page.getByRole('radiogroup', { name: 'Кого спросить' }).count()));
      expect(has.filter(Boolean)).toHaveLength(1);
      found = phones[has.findIndex(Boolean)];
    }).toPass();
    return found!;
  }

  // 1. The asker writes a question to the next player.
  const first = await asker();
  const [target, third] = phones.filter((p) => p !== first);
  await first.page.getByRole('radio', { name: target!.name }).click();
  await first.page.getByLabel(`Вопрос для: ${target!.name}`).fill('Что ты видишь вокруг?');
  await first.page.getByRole('button', { name: 'Спросить' }).click();

  for (const phone of phones) await expect(feed(phone.page)).toContainText('Что ты видишь вокруг?');
  await expect(panel(third!.page)).toContainText(`${first.name} ждёт ответа от ${target!.name}`);
  await expect(feed(third!.page)).toContainText('ждём ответа…');

  // 2. The player asked answers (Enter sends); now it is their turn, but not back to the first.
  const answer = target!.page.getByLabel(`${first.name} спрашивает тебя — ответь`);
  await answer.fill('Много людей');
  await answer.press('Enter');
  for (const phone of phones) {
    const name = phone === target ? `${target!.name} (ты)` : target!.name; // your own name is marked
    await expect(feed(phone.page)).toContainText(`${name}: Много людей`);
  }
  expect(await asker()).toBe(target);
  const choices = target!.page.getByRole('radiogroup', { name: 'Кого спросить' }).getByRole('radio');
  await expect(choices).toHaveCount(1);
  await expect(choices).toHaveText(third!.name);

  // 3. Both civilians accuse the spy, the host doesn't wait for the last try, and the feed is gone with the round.
  const cards = new Map(await Promise.all(phones.map(async (p) => [p, await peekCard(p.page)] as const)));
  const spy = phones.find((p) => cards.get(p)!.isSpy)!;
  for (const civilian of phones.filter((p) => p !== spy)) {
    const row = civilian.page.getByRole('listitem').filter({ hasText: spy.name }).filter({ has: civilian.page.getByRole('button', { name: 'Шпион?' }) });
    await row.getByRole('button', { name: 'Шпион?' }).click();
  }
  for (const phone of phones) await expect(phone.page.getByText('Последний шанс назвать локацию')).toBeVisible();
  await host.page.getByRole('button', { name: 'Закончить раунд' }).click();
  for (const phone of phones) {
    await expect(phone.page.getByText('Мирные победили')).toBeVisible();
    await expect(phone.page.getByText('Много людей')).toHaveCount(0);
  }
});
