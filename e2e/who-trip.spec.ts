import { expect, type Browser, type Page } from '@playwright/test';
import { openPhone, test, typeName, unreliableNetwork, type Phone } from './phones';

// "Кто из нас?": from the page of the game to the results, on several phones.

// Every test has a room and an address of its own, so they needn't wait for one another.
test.describe.configure({ mode: 'parallel' });

const NAMES = ['Миша', 'Аня', 'Олег', 'Ира'];

async function gather(browser: Browser, names = NAMES): Promise<Phone[]> {
  const phones = await Promise.all(names.map((name) => openPhone(browser, name)));
  await gatherIn(phones);
  return phones;
}

async function gatherIn([host, ...guests]: Phone[]) {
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
}

const choice = (page: Page) => page.locator('.choice-list button');
const next = (page: Page) => page.getByRole('button', { name: 'Дальше' });
const start = (page: Page) => page.getByRole('button', { name: 'Поехали!' });
const onAll = (phones: Phone[], check: (page: Page) => Promise<void>) => Promise.all(phones.map(({ page }) => check(page)));

/** The votes and the heroes of a stop that has a special card after them. */
async function playQuestions(phones: Phone[]) {
  for (let card = 1; card <= 4; card++) {
    await onAll(phones, async (page) => {
      await expect(page.getByText(`Вопрос ${card} из 5`)).toBeVisible();
      await choice(page).first().click();
    });
    await next(phones[0]!.page).click();
  }
}

/** The last card of a stop: everybody writes, then the battles; `next` turns the last reveal too. */
async function playJokes(phones: Phone[]) {
  const [host] = phones;
  await onAll(phones, async (page) => {
    await page.getByLabel('Твой ответ').fill(`Шутка ${Math.random()}`);
    await page.getByRole('button', { name: 'Готово' }).click();
  });
  for (let battle = 1; battle <= 2; battle++) {
    await onAll(phones, (page) => expect(page.getByText(`Битва ${battle} из 2`)).toBeVisible());
    await voteInBattle(phones);
    await next(host!.page).click();
  }
}

/** Those who may vote choose the first joke. */
async function voteInBattle(phones: Phone[]) {
  await onAll(phones, async (page) => {
    await expect(page.getByText(/Это твоя битва|Что смешнее/)).toBeVisible();
    if (await page.getByText('Что смешнее?').isVisible()) await choice(page).first().click();
  });
  await onAll(phones, (page) => expect(page.locator('.reveal .joke')).toHaveCount(2));
}

test('a short trip of four, with a reload in the middle of a question', async ({ browser }) => {
  const phones = await gather(browser);
  const [host, guest] = phones;
  // Rooms of this game can be pinned too (switch-game.spec.ts), by the host only.
  await expect(host!.page.getByRole('button', { name: 'Закрепить комнату' })).toBeVisible();
  await expect(guest!.page.getByRole('button', { name: 'Закрепить комнату' })).toHaveCount(0);
  await host!.page.getByRole('radio', { name: 'Короткая' }).click();
  await host!.page.getByRole('radiogroup', { name: 'Чей факт?' }).getByRole('radio', { name: 'Нет' }).click();
  await host!.page.getByRole('radiogroup', { name: 'Финал' }).getByRole('radio', { name: 'Нет' }).click();
  await expect(guest!.page.getByText('Длина: Короткая')).toBeVisible();
  await start(host!.page).click();

  for (let stop = 1; stop <= 2; stop++) {
    await onAll(phones, (page) => expect(page.getByText(`Остановка ${stop} из 2`)).toBeVisible());
    await expect(next(guest!.page)).toBeHidden(); // the host's for the first seconds
    await next(host!.page).click();
    for (let card = 1; card <= 4; card++) {
      await onAll(phones, (page) => expect(page.getByText(`Вопрос ${card} из 5`)).toBeVisible());
      await choice(guest!.page).first().click();
      await expect(host!.page.getByText('Ответили: 1 из 4')).toBeVisible();
      if (card === 2) {
        const question = await guest!.page.locator('.trip-question').innerText();
        await guest!.page.reload();
        await expect(guest!.page.locator('.trip-question')).toHaveText(question);
        await expect(choice(guest!.page).first()).toHaveAttribute('aria-pressed', 'true');
      }
      for (const { page } of phones.filter((phone) => phone !== guest)) await choice(page).last().click();
      await onAll(phones, (page) => expect(page.locator('.players')).toBeVisible()); // who answered what
      await next(host!.page).click();
    }
    await playJokes(phones); // at the first stop too: they are instead of "whose fact"
    await expect(guest!.page.getByText('Остановка позади')).toBeVisible();
    await next(host!.page).click();
  }

  await onAll(phones, (page) => expect(page.getByText('Итоги поездки')).toBeVisible());
  await expect(guest!.page.getByText('Позади 2 остановки и 10 вопросов')).toBeVisible();
  await host!.page.getByRole('button', { name: 'Ещё поездка' }).click();
  await onAll(phones, (page) => expect(page.getByText('Остановка 1 из 2')).toBeVisible());
});

test('a battle of jokes: a reload and a lost connection while writing, the votes, the authors', async ({ browser }) => {
  const phones = await Promise.all(NAMES.map((name) => openPhone(browser, name)));
  const network = await unreliableNetwork(phones[2]!.page);
  await gatherIn(phones);
  const [host, guest, lost] = phones;
  await host!.page.getByRole('radio', { name: 'Короткая' }).click();
  await host!.page.getByRole('radiogroup', { name: 'Чей факт?' }).getByRole('radio', { name: 'Нет' }).click();
  await start(host!.page).click();
  const field = (page: Page) => page.getByLabel('Твой ответ');
  // To the jokes, which are instead of "whose fact": four questions before them.
  await next(host!.page).click();
  for (let card = 1; card <= 4; card++) {
    await onAll(phones, (page) => choice(page).first().click());
    await next(host!.page).click();
  }

  await expect(guest!.page.getByText('Это увидят только игроки этой комнаты')).toBeVisible();
  await expect(guest!.page.getByRole('button', { name: /Джокер|Другой вопрос/ })).toHaveCount(0);
  await field(guest!.page).fill('Рыжий кот');
  await guest!.page.waitForTimeout(1200); // the draft leaves within a second
  await guest!.page.reload();
  await expect(field(guest!.page)).toHaveValue('Рыжий кот');
  await guest!.page.getByRole('button', { name: 'Готово' }).click();
  // Without a connection one can go on writing, but not send.
  await network.drop();
  await expect(lost!.page.getByText('Нет связи')).toBeVisible();
  await field(lost!.page).fill('Без сети');
  await expect(lost!.page.getByRole('button', { name: 'Готово' })).toBeDisabled();
  await network.restore();
  await expect(lost!.page.getByRole('button', { name: 'Готово' })).toBeEnabled({ timeout: 15_000 });
  await expect(field(lost!.page)).toHaveValue('Без сети');
  await expect(host!.page.getByText('Ответили: 1 из 4')).toBeVisible();
  for (const { page, name } of phones.filter((phone) => phone !== guest)) {
    await field(page).fill(`Шутка от ${name}`);
    await field(page).press('Enter');
  }

  const seen: string[] = [];
  for (let battle = 1; battle <= 2; battle++) {
    await onAll(phones, (page) => expect(page.getByText(`Битва ${battle} из 2`)).toBeVisible());
    await voteInBattle(phones);
    await expect(host!.page.locator('.reveal .leader')).toHaveCount(1);
    for (const row of await host!.page.locator('.reveal > li').all()) seen.push((await row.innerText()).replace(/\s+/g, ' '));
    await next(host!.page).click();
  }
  expect(seen).toHaveLength(4);
  expect(seen.find((row) => row.includes('Рыжий кот'))).toContain('Аня');
  for (const name of ['Миша', 'Олег', 'Ира']) expect(seen.find((row) => row.includes(`Шутка от ${name}`))!.split(name).length).toBeGreaterThan(2);
  await expect(guest!.page.getByText('Остановка позади')).toBeVisible();
});

test('18+ starts when everybody has confirmed; too few themes do not start at all', async ({ browser }) => {
  const phones = await gather(browser, NAMES.slice(0, 3));
  const [host, guest] = phones;
  await host!.page.getByRole('radio', { name: '18+' }).click();
  await expect(start(host!.page)).toBeDisabled();
  for (const [i, { page }] of phones.entries()) {
    await page.getByRole('button', { name: 'Мне есть 18, играю' }).click();
    await expect(guest!.page.getByText(`Подтвердили ${i + 1} из 3`, { exact: true })).toBeVisible();
  }
  await expect(start(host!.page)).toBeEnabled();

  for (const theme of ['Путешествия', 'Любовь', 'Интернет', 'Быт', 'Семья', 'Деньги', 'Технологии', 'Спорт', 'Вечеринка']) {
    await host!.page.getByRole('checkbox', { name: theme }).click();
    await expect(host!.page.getByRole('checkbox', { name: theme })).not.toBeChecked();
  }
  await expect(host!.page.locator('.problem')).toContainText('Тем мало');
  await expect(start(host!.page)).toBeDisabled();
  await host!.page.getByRole('checkbox', { name: 'Любовь' }).click();
  await start(host!.page).click();
  await onAll(phones, (page) => expect(page.getByText('Остановка 1 из 4')).toBeVisible());
});

test('another question: a new text for everybody, one for each player', async ({ browser }) => {
  const phones = await gather(browser, NAMES.slice(0, 3));
  const [host, guest] = phones;
  await start(host!.page).click();
  await next(host!.page).click();
  const question = host!.page.locator('.trip-question');
  const before = await question.innerText();
  await guest!.page.getByRole('button', { name: 'Другой вопрос' }).click();
  await expect(question).not.toHaveText(before);
  await onAll(phones, (page) => expect(page.getByText('Вопрос заменили')).toBeVisible());
  await expect(guest!.page.getByRole('button', { name: 'Другой вопрос' })).toBeHidden();
  await expect(host!.page.getByRole('button', { name: 'Другой вопрос' })).toBeVisible();
  // Its time is ten seconds.
  await expect(host!.page.getByRole('button', { name: 'Другой вопрос' })).toBeHidden({ timeout: 12_000 });
});

test('a link of "Spy" with the code of this game leads to the room, and its address becomes right', async ({ browser }) => {
  const [host] = await gather(browser, NAMES.slice(0, 1));
  const code = host!.page.url().slice(-4);
  const guest = await openPhone(browser, 'Аня');
  await guest.page.goto(`/spy/${code}`);
  await typeName(guest.page, 'Аня');
  await guest.page.getByRole('button', { name: 'Войти в комнату' }).click();
  await expect(guest.page.getByText('Кто за столом')).toBeVisible();
  await expect(guest.page).toHaveURL(new RegExp(`/who/${code}$`));
  await expect(guest.page).toHaveTitle(`Кто из нас? · ${code}`);
});

test('points: a joker doubles them, the table adds them up', async ({ browser }) => {
  const phones = await gather(browser);
  const [host, guest] = phones;
  await host!.page.getByRole('radio', { name: 'Короткая' }).click();
  for (const special of ['Чей факт?', 'Битвы шуток']) await host!.page.getByRole('radiogroup', { name: special }).getByRole('radio', { name: 'Нет' }).click();
  await host!.page.getByRole('radiogroup', { name: 'Финал' }).getByRole('radio', { name: 'Нет' }).click();
  await start(host!.page).click();
  await next(host!.page).click();

  const joker = (page: Page) => page.getByRole('button', { name: /Джокер ×2/ });
  await joker(guest!.page).click();
  await expect(guest!.page.getByText('Теперь выбери ответ')).toBeVisible();
  for (const { page } of [guest!, host!, phones[2]!]) await page.getByRole('button', { name: 'Олег' }).click();
  // The joker survives a reload, and nobody else can see it.
  await expect(host!.page.getByText('Ответили: 3 из 4')).toBeVisible();
  await guest!.page.reload();
  await expect(joker(guest!.page)).toHaveAttribute('aria-pressed', 'true');
  expect(phones[3]!.frames.join('')).not.toMatch(/"jokers":\[|"mine":true/);
  await phones[3]!.page.getByRole('button', { name: 'Олег' }).click();

  await expect(guest!.page.getByText('Твои очки: +2000')).toBeVisible();
  await expect(host!.page.getByText('Твои очки: +1000')).toBeVisible();
  await expect(host!.page.getByText('Аня 🃏')).toBeVisible();
  await next(host!.page).click();
  await expect(joker(guest!.page)).toContainText('осталось 1');

  for (let card = 2; card <= 5; card++) {
    await onAll(phones, (page) => expect(page.getByText(`Вопрос ${card} из 5`)).toBeVisible());
    await Promise.all(phones.map(({ page }) => choice(page).first().click()));
    await expect(next(host!.page)).toBeVisible();
    await next(host!.page).click();
  }
  const rows = host!.page.getByRole('list', { name: 'Таблица' }).getByRole('listitem');
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText('🥇 Аня');
  await expect(rows.first()).toContainText('6000');
  await expect(rows.nth(1)).toContainText('5000');
  await next(host!.page).click();
  await expect(guest!.page.getByText('Последняя остановка: очки ×2')).toBeVisible();
  await next(host!.page).click();
  await expect(choice(guest!.page).first()).toBeVisible();
  await expect(joker(guest!.page)).toHaveCount(0);
});

test('anonymous votes: how many, not who; no such setting for three', async ({ browser }) => {
  const phones = await gather(browser);
  const [host, guest] = phones;
  await host!.page.getByRole('radio', { name: 'Анонимные' }).click();
  await expect(guest!.page.getByText('Голоса: Анонимные')).toBeVisible();
  await start(host!.page).click();
  await next(host!.page).click();
  for (const { page } of phones) await page.getByRole('button', { name: 'Олег' }).click();
  await expect(guest!.page.getByText('4 голоса')).toBeVisible();
  await expect(guest!.page.getByText('Голоса анонимные: очки покажем в таблице')).toBeVisible();
  await expect(guest!.page.locator('.players')).not.toContainText('←');
  expect(guest!.frames.join('')).not.toContain('"votes":{');

  await host!.page.getByRole('button', { name: 'Выйти из комнаты' }).click();
  await gather(browser, NAMES.slice(0, 3)).then(async ([other]) => {
    await expect(other!.page.getByRole('radio', { name: 'Быстро' })).toBeVisible();
    await expect(other!.page.getByRole('radio', { name: 'Анонимные' })).toHaveCount(0);
  });
});

test('everybody has an animal of their own: in the lobby, on the buttons, after a reload', async ({ browser }) => {
  const phones = await gather(browser);
  const [host, guest] = phones;
  const animals = (page: Page, list: string) => page.locator(`${list} .avatar`).allInnerTexts();
  const inLobby = await animals(host!.page, '.players');
  expect(inLobby).toHaveLength(4);
  expect(new Set(inLobby).size).toBe(4);
  await expect.poll(() => animals(guest!.page, '.players')).toEqual(inLobby);

  await start(host!.page).click();
  await next(host!.page).click();
  await expect(choice(guest!.page)).toHaveCount(4);
  expect(await animals(guest!.page, '.choice-list')).toEqual(inLobby);
  await guest!.page.reload();
  await expect(choice(guest!.page)).toHaveCount(4);
  expect(await animals(guest!.page, '.choice-list')).toEqual(inLobby);

  // The reveal: who is leading, who voted, who agreed with you.
  for (const { page } of phones.slice(0, 3)) await page.getByRole('button', { name: 'Олег' }).click();
  await expect(guest!.page.getByText('Готово, ждём остальных')).toBeVisible();
  await phones[3]!.page.getByRole('button', { name: 'Аня' }).click();
  await expect(guest!.page.locator('.leader')).toHaveCount(1);
  await expect(guest!.page.locator('.leader b')).toHaveText('Олег');
  await expect(guest!.page.locator('.leader .chip')).toHaveCount(3);
  await expect(guest!.page.getByText('С тобой совпали: Миша, Олег')).toBeVisible();
  await expect(phones[3]!.page.getByText('В этот раз ни с кем не совпало')).toBeVisible();
});

test('the question and the counter stay in sight while the answers scroll', async ({ browser }) => {
  const [host, ...others] = await gather(browser, [...NAMES, 'Дима', 'Петя', 'Юля', 'Женя']);
  const { page } = host!;
  await page.setViewportSize({ width: 390, height: 660 });
  await start(page).click();
  await next(page).click();
  await expect(choice(page)).toHaveCount(8);
  await choice(page).last().scrollIntoViewIfNeeded();
  await expect(page.locator('.trip-question')).toBeInViewport({ ratio: 1 });
  await expect(page.getByText('Ответили: 0 из 8')).toBeInViewport({ ratio: 1 });
  await choice(page).last().click(); // not under anything
  await expect(page.getByText('Ответили: 1 из 8')).toBeVisible();
  // On a very low screen nothing is stuck: the answers would have no room.
  const low = others[0]!.page;
  await low.setViewportSize({ width: 390, height: 480 });
  await choice(low).first().scrollIntoViewIfNeeded();
  await choice(low).last().click();
  await expect(page.getByText('Ответили: 2 из 8')).toBeVisible();
});

test('from the lobby to the results: a title for everybody, a new trip with new questions, back to the settings', async ({ browser }) => {
  const phones = await gather(browser);
  const [host, guest] = phones;
  await expect(guest!.page.locator('.narrator')).toHaveText(/\S/); // the narrator greets everybody in the lobby
  await host!.page.getByRole('radio', { name: 'Короткая' }).click();
  await host!.page.getByRole('radiogroup', { name: 'Чей факт?' }).getByRole('radio', { name: 'Нет' }).click();
  await host!.page.getByRole('radiogroup', { name: 'Финал' }).getByRole('radio', { name: 'Нет' }).click();
  await start(host!.page).click();

  /** Plays so many stops and gives back their questions. */
  async function play(stops: number): Promise<string[]> {
    const questions: string[] = [];
    for (let stop = 1; stop <= stops; stop++) {
      await onAll(phones, (page) => expect(page.getByText(`Остановка ${stop} из 2`)).toBeVisible());
      await next(host!.page).click();
      for (let card = 1; card <= 4; card++) {
        await onAll(phones, (page) => expect(page.getByText(`Вопрос ${card} из 5`)).toBeVisible());
        questions.push(await guest!.page.locator('.trip-question').innerText());
        await choice(guest!.page).first().click();
        await expect(guest!.page.getByText('Готово, ждём остальных')).toBeVisible();
        if (stop === 1 && card === 4) {
          await guest!.page.reload(); // in the middle of an answer about a hero
          await expect(choice(guest!.page).first()).toHaveAttribute('aria-pressed', 'true');
          await expect(host!.page.getByText('Ответили: 1 из 4')).toBeVisible();
        }
        await Promise.all(phones.filter((phone) => phone !== guest).map(({ page }) => choice(page).first().click()));
        await expect(guest!.page.locator('.reveal')).toBeVisible();
        // Everybody has answered the same: the narrator can't keep silent the first time.
        if (stop === 1 && card === 1) await onAll(phones, (page) => expect(page.locator('.narrator')).toHaveCount(1));
        await next(host!.page).click();
      }
      await playJokes(phones);
      await expect(guest!.page.getByText('Остановка позади')).toBeVisible();
      await next(host!.page).click();
    }
    return questions;
  }

  const first = await play(2);
  await onAll(phones, (page) => expect(page.getByText('Итоги поездки')).toBeVisible());
  await expect(guest!.page.getByRole('list', { name: 'Пьедестал' })).toBeVisible();
  const titles = guest!.page.getByRole('list', { name: 'Таблица' }).locator('.player-title');
  await expect(titles).toHaveCount(4);
  // The same on every phone, and still there after a reload.
  const given = await titles.allInnerTexts();
  await guest!.page.reload();
  await expect(titles).toHaveText(given.map((title) => title.replace(/\s+/g, ' ')), { useInnerText: true });
  expect(await host!.page.locator('.player-title').allInnerTexts()).toEqual(given);
  await expect(guest!.page.locator('.narrator')).toHaveCount(1);

  await host!.page.getByRole('button', { name: 'В лобби' }).click();
  await onAll(phones, (page) => expect(page.getByText('Кто за столом')).toBeVisible());
  await expect(guest!.page.getByText('Длина: Короткая')).toBeVisible();
  await host!.page.getByRole('button', { name: 'Новая поездка' }).click();
  const second = await play(1);
  expect(first.filter((question) => second.includes(question))).toEqual([]);
});

test('an evening of jokes: chosen in the lobby, two rounds, a final of three answers, the results', async ({ browser }) => {
  const phones = await gather(browser, NAMES.slice(0, 3));
  const [host, guest] = phones;
  await host!.page.getByRole('radio', { name: 'Вечер шуток' }).click();
  await expect(guest!.page.getByText('Программа: Вечер шуток')).toBeVisible();
  // Nothing to choose about stops, and it doesn't wait for themes.
  await expect(host!.page.getByRole('radiogroup', { name: 'Длина' })).toHaveCount(0);
  await expect(host!.page.getByRole('checkbox', { name: 'Любовь' })).toHaveCount(0);
  await host!.page.getByRole('button', { name: 'Начать вечер' }).click();

  for (const [round, fields, battles, times] of [['Раунд 1', 2, 2, ''], ['Раунд 2', 2, 2, 'Очки ×2'], ['Финал', 3, 1, 'Очки ×3']] as const) {
    await onAll(phones, (page) => expect(page.getByRole('heading', { name: round })).toBeVisible());
    if (times) await expect(guest!.page.getByText(times)).toBeVisible();
    await next(host!.page).click();
    await Promise.all(
      phones.map(async ({ page, name }) => {
        await expect(page.locator('textarea')).toHaveCount(fields);
        for (let i = 0; i < fields; i++) await page.locator('textarea').nth(i).fill(`${name} шутит ${i + 1}`);
        await page.getByRole('button', { name: 'Готово' }).click();
      }),
    );
    for (let battle = 1; battle <= battles; battle++) {
      await onAll(phones, (page) => expect(page.getByText(`Битва ${battle} из ${battles}`)).toBeVisible());
      for (const { page } of phones) await choice(page).and(page.locator(':enabled')).first().click();
      await expect(guest!.page.locator('.reveal .joke')).toHaveCount(3);
      if (round === 'Финал') await expect(guest!.page.locator('.reveal .joke').first()).toContainText('3. ');
      await next(host!.page).click();
    }
    await expect(guest!.page.getByText('Часть позади')).toBeVisible();
    await next(host!.page).click();
  }
  await onAll(phones, (page) => expect(page.getByRole('heading', { name: 'Итоги вечера' })).toBeVisible());
  await expect(guest!.page.getByText('Два раунда и финал позади')).toBeVisible();
  await expect(guest!.page.locator('.player-title')).toHaveCount(3);
  await expect(host!.page.getByRole('button', { name: 'Новый вечер шуток' })).toBeVisible();
});

test('a strange fact: everybody lies, then looks for the truth', async ({ browser }) => {
  const phones = await gather(browser, NAMES.slice(0, 3));
  const [host, guest, third] = phones;
  const facts = host!.page.getByRole('radiogroup', { name: 'Правда или бред' });
  await expect(facts).toBeVisible();
  // A short trip has no place for them.
  await host!.page.getByRole('radio', { name: 'Короткая' }).click();
  await expect(facts).toHaveCount(0);
  await host!.page.getByRole('radio', { name: 'Обычная' }).click();
  for (const other of ['Битвы шуток', 'Правда о герое']) await host!.page.getByRole('radiogroup', { name: other }).getByRole('radio', { name: 'Нет' }).click();
  await start(host!.page).click();

  // The only special card left: it ends the first stop already.
  await next(host!.page).click();
  await playQuestions(phones);

  const lie = (page: Page) => page.getByLabel(/^Твоя ложь/);
  const ready = (page: Page) => page.getByRole('button', { name: 'Готово' }).click();
  await expect(host!.page.getByText('Факт настоящий', { exact: false })).toBeVisible();
  for (const [i, { page }] of phones.entries()) {
    await lie(page).fill(`Выдумка ${'абв'[i]!.repeat(6)}.`);
    await ready(page);
  }

  const options = ['аааааа', 'бббббб', 'вввввв'].map((end) => `выдумка ${end}`);
  await expect(choice(guest!.page)).toHaveCount(5);
  await expect(choice(guest!.page).filter({ hasText: options[1] })).toBeDisabled();
  // Two believe the guest; the guest takes the first there is.
  for (const { page } of [host!, third!]) await choice(page).filter({ hasText: options[1] }).click();
  await choice(guest!.page).and(guest!.page.locator(':enabled')).first().click();
  await onAll(phones, async (page) => {
    await expect(page.locator('.reveal li').last()).toContainText('✅ Правда');
    await expect(page.locator('.reveal li', { hasText: options[1] })).toContainText('Аня');
    await expect(page.locator('.reveal li', { hasText: options[1] })).toContainText('Миша');
  });
  await expect(guest!.page.getByText(/^Твои очки: \+/)).toBeVisible();
  await next(host!.page).click();
  await expect(guest!.page.getByText('Остановка позади')).toBeVisible();
});

test('an evening of lies about the world for two: from the lobby to the results', async ({ browser }) => {
  const phones = await gather(browser, NAMES.slice(0, 2));
  const [host, guest] = phones;
  // The trip needs one more.
  await expect(start(host!.page)).toBeDisabled();
  await host!.page.getByRole('radio', { name: 'Враньё про мир' }).click();
  await expect(guest!.page.getByText('Программа: Враньё про мир')).toBeVisible();
  // The facts are for any table: no level to choose.
  await expect(host!.page.getByRole('radiogroup', { name: 'Уровень' })).toHaveCount(0);
  await host!.page.getByRole('button', { name: 'Начать вечер' }).click();

  const mine = (page: Page) => page.getByText('Выбери тему', { exact: true });
  const choosers: string[] = [];
  for (const [round, facts, times] of [['Раунд 1', 3, ''], ['Раунд 2', 3, 'Очки ×2'], ['Финал', 1, 'Очки ×3']] as const) {
    await onAll(phones, (page) => expect(page.getByRole('heading', { name: round })).toBeVisible());
    if (times) await expect(guest!.page.getByText(times)).toBeVisible();
    await next(host!.page).click();
    for (let fact = 1; fact <= facts; fact++) {
      if (facts > 1) await onAll(phones, (page) => expect(page.getByText(`Факт ${fact} из ${facts}`)).toBeVisible());
      await onAll(phones, (page) => expect(choice(page)).toHaveCount(4));
      const chooser = (await mine(host!.page).isVisible()) ? host! : guest!;
      const other = chooser === host ? guest! : host!;
      choosers.push(chooser.name);
      await expect(other.page.getByText(`Тему выбирает ${chooser.name}`)).toBeVisible();
      await expect(choice(other.page).first()).toBeDisabled();
      await choice(chooser.page).last().click();

      for (const [i, { page }] of phones.entries()) {
        await page.getByLabel(/^Твоя ложь/).fill(`выдумка ${'аб'[i]!.repeat(6)}`);
        await page.getByRole('button', { name: 'Готово' }).click();
      }
      await onAll(phones, (page) => expect(page.getByRole('link', { name: 'Не верю' })).toHaveCount(0));
      // Each believes the other.
      await choice(host!.page).filter({ hasText: 'бббббб' }).click();
      await choice(guest!.page).filter({ hasText: 'аааааа' }).click();
      await onAll(phones, async (page) => {
        await expect(page.locator('.reveal li').last()).toContainText('✅ Правда');
        const link = page.getByRole('link', { name: 'Не верю' });
        await expect(link).toHaveAttribute('href', /^https:\/\//);
        await expect(link).toHaveAttribute('target', '_blank');
      });
      await next(host!.page).click();
    }
    await expect(guest!.page.getByText('Часть позади')).toBeVisible();
    await next(host!.page).click();
  }
  // In turn, whoever was first.
  for (let i = 1; i < 6; i++) expect(choosers[i]).not.toBe(choosers[i - 1]);

  await onAll(phones, (page) => expect(page.getByRole('heading', { name: 'Итоги вечера' })).toBeVisible());
  await expect(guest!.page.locator('.player-title')).toHaveCount(2);
  await host!.page.getByRole('button', { name: 'Новый вечер вранья' }).click();
  await onAll(phones, (page) => expect(page.getByRole('heading', { name: 'Раунд 1' })).toBeVisible());
});

test('the truth about the hero: another question, the hero watches the others choose, a lie that is the truth', async ({ browser }) => {
  const phones = await gather(browser, NAMES.slice(0, 3));
  const [host] = phones;
  await host!.page.getByRole('radio', { name: 'Короткая' }).click();
  await expect(host!.page.getByRole('radiogroup', { name: 'Правда о герое' })).toBeVisible();
  await host!.page.getByRole('radiogroup', { name: 'Битвы шуток' }).getByRole('radio', { name: 'Нет' }).click();
  await start(host!.page).click();
  await next(host!.page).click();
  await playQuestions(phones); // three players: it ends the first stop

  await onAll(phones, (page) => expect(page.getByLabel(/^(Правда|Твоя ложь) —/)).toBeVisible());
  const isHero = await Promise.all(phones.map(({ page }) => page.getByText('Это про тебя').isVisible()));
  expect(isHero.filter(Boolean)).toHaveLength(1);
  const hero = phones[isHero.indexOf(true)]!;
  const [lucky, liar] = phones.filter((phone) => phone !== hero);
  const field = (page: Page) => page.getByLabel(/^(Правда|Твоя ложь) —/);

  // Only the hero has the button, and everybody gets the new question.
  const before = await hero.page.locator('.trip-question').innerText();
  await expect(lucky!.page.getByRole('button', { name: 'Другой вопрос' })).toHaveCount(0);
  await field(liar!.page).fill('начатая ложь');
  await hero.page.getByRole('button', { name: 'Другой вопрос' }).click();
  await onAll(phones, async (page) => {
    await expect(page.locator('.trip-question')).not.toHaveText(before);
    await expect(page.getByText('Вопрос заменили')).toBeVisible();
    await expect(field(page)).toHaveValue('');
  });

  for (const [phone, text] of [[hero, 'чистая правда'], [lucky!, 'Чистая правда!'], [liar!, 'выдумка вввввв']] as const) {
    await field(phone.page).fill(text);
    await phone.page.getByRole('button', { name: 'Готово' }).click();
  }
  await expect(hero.page.getByText('Смотри, кто во что поверил')).toBeVisible();
  await expect(choice(hero.page)).toHaveCount(0);
  await expect(choice(liar!.page)).toHaveCount(5);
  await expect(lucky!.page.getByText('В точку!')).toHaveCount(0);
  await choice(lucky!.page).filter({ hasText: 'выдумка вввввв' }).click();
  // The hero sees it at once, the others don't.
  await expect(hero.page.locator('.reveal li', { hasText: 'выдумка вввввв' })).toContainText('1 голос');
  await expect(liar!.page.getByText('1 голос')).toHaveCount(0);
  await choice(liar!.page).filter({ hasText: 'чистая правда' }).click();

  await onAll(phones, async (page) => {
    const truth = page.locator('.reveal li').last();
    await expect(truth).toContainText('чистая правда');
    await expect(truth).toContainText(`В точку! ${lucky!.name}`);
    await expect(page.getByText('Твои очки: +1000')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Не верю' })).toHaveCount(0);
  });
  await next(host!.page).click();
  await expect(host!.page.getByText('Остановка позади')).toBeVisible();
});

test('the final: two truths and a lie, a reload while writing, the author watches, then the results', async ({ browser }) => {
  const phones = await gather(browser, NAMES.slice(0, 3));
  const [host, guest] = phones;
  await host!.page.getByRole('radio', { name: 'Короткая' }).click();
  for (const other of ['Битвы шуток', 'Правда о герое']) await host!.page.getByRole('radiogroup', { name: other }).getByRole('radio', { name: 'Нет' }).click();
  await start(host!.page).click();
  for (let stop = 1; stop <= 2; stop++) {
    await expect(host!.page.getByText(`Остановка ${stop} из 2`)).toBeVisible();
    await expect(host!.page.getByText('очки ×2')).toHaveCount(0);
    await next(host!.page).click();
    for (let card = 1; card <= 5; card++) {
      await onAll(phones, async (page) => {
        await expect(page.getByText(`Вопрос ${card} из 5`)).toBeVisible();
        await choice(page).first().click();
      });
      await next(host!.page).click();
    }
    await expect(host!.page.getByText('Остановка позади')).toBeVisible();
    await next(host!.page).click();
  }

  await onAll(phones, (page) => expect(page.getByRole('heading', { name: 'Финал' })).toBeVisible());
  await next(host!.page).click();
  const ready = (page: Page) => page.getByRole('button', { name: 'Готово' });
  const write = async (page: Page, texts: string[]) => {
    for (const [i, label] of ['Правда 1', 'Правда 2', 'Ложь'].entries()) await page.getByLabel(label).fill(texts[i]!);
  };
  await write(guest!.page, ['кот', 'собака', 'Кот']);
  await expect(guest!.page.getByText('Два одинаковых утверждения')).toBeVisible();
  await expect(ready(guest!.page)).toBeDisabled();
  await guest!.page.getByLabel('Ложь').fill('выдумка Аня');
  await guest!.page.waitForTimeout(1500); // the draft leaves once a second
  await guest!.page.reload();
  await expect(guest!.page.getByLabel('Ложь')).toHaveValue('выдумка Аня');
  await ready(guest!.page).click();
  for (const { page, name } of phones.filter((phone) => phone !== guest)) {
    await write(page, [`правда ${name}`, `другая правда ${name}`, `выдумка ${name}`]);
    await ready(page).click();
  }

  const authors: string[] = [];
  for (let turn = 1; turn <= 3; turn++) {
    await onAll(phones, (page) => expect(page.getByText(`Игрок ${turn} из 3`)).toBeVisible());
    const isAuthor = await Promise.all(phones.map(({ page }) => page.getByText('Это про тебя').isVisible()));
    const author = phones[isAuthor.indexOf(true)]!;
    authors.push(author.name);
    const others = phones.filter((phone) => phone !== author);
    await expect(choice(author.page)).toHaveCount(0);
    await choice(others[0]!.page).filter({ hasText: 'выдумка' }).click();
    await expect(author.page.locator('.reveal li', { hasText: 'выдумка' })).toContainText('1 голос');
    await expect(others[1]!.page.getByText('1 голос')).toHaveCount(0);
    await expect(others[1]!.page.getByText('🤥')).toHaveCount(0);
    await choice(others[1]!.page).filter({ hasNotText: 'выдумка' }).first().click();
    await onAll(phones, (page) => expect(page.locator('.reveal li', { hasText: 'выдумка' })).toContainText('🤥 Ложь'));
    await expect(others[0]!.page.getByText('Твои очки: +1000')).toBeVisible(); // one of two lies
    await expect(author.page.getByText('Твои очки: +500')).toBeVisible(); // half of the others
    await next(host!.page).click();
  }
  expect(new Set(authors).size).toBe(3);
  await onAll(phones, (page) => expect(page.getByText('Итоги поездки')).toBeVisible());
  await expect(guest!.page.locator('.player-title')).toHaveCount(3);
});

test('an evening of lies about us: from the lobby to the results, a question of one’s own changed, a reload', async ({ browser }) => {
  const phones = await gather(browser, NAMES.slice(0, 3));
  const [host, guest, third] = phones;
  await host!.page.getByRole('radio', { name: 'Враньё про нас' }).click();
  await expect(guest!.page.getByText('Программа: Враньё про нас')).toBeVisible();
  // Every theme of the level, and no length: only the level is left to choose.
  await expect(host!.page.getByRole('radiogroup', { name: 'Кто за столом' })).toBeVisible();
  await expect(host!.page.getByRole('radiogroup', { name: 'Длина' })).toHaveCount(0);
  await host!.page.getByRole('button', { name: 'Начать вечер' }).click();
  await onAll(phones, (page) => expect(page.getByRole('heading', { name: 'Враньё про нас' })).toBeVisible());
  await next(host!.page).click();

  const field = (page: Page) => page.getByLabel(/^(Правда|Твоя ложь) —/);
  const question = (page: Page) => page.locator('.trip-question');
  const send = async (page: Page, text: string) => {
    await field(page).fill(text);
    await page.getByRole('button', { name: 'Готово' }).click();
  };
  await onAll(phones, (page) => expect(page.getByText('Это про тебя. Напиши правду.')).toBeVisible());
  const before = await Promise.all(phones.map(({ page }) => question(page).innerText()));
  expect(new Set(before).size).toBe(3);

  // Only the guest's question changes; what the others have typed stays.
  await field(host!.page).fill('правда Миша');
  await field(guest!.page).fill('ответ на старый вопрос');
  await guest!.page.getByRole('button', { name: 'Другой вопрос' }).click();
  await expect(question(guest!.page)).not.toHaveText(before[1]!);
  await expect(field(guest!.page)).toHaveValue('');
  await expect(guest!.page.getByRole('button', { name: 'Другой вопрос' })).toHaveCount(0);
  await expect(question(host!.page)).toHaveText(before[0]!);
  await expect(field(host!.page)).toHaveValue('правда Миша');

  await send(guest!.page, 'правда Аня');
  await guest!.page.reload();
  await expect(guest!.page.getByText('правда Аня')).toBeVisible();
  await host!.page.getByRole('button', { name: 'Готово' }).click();
  await send(third!.page, 'правда Олег');

  const heroes: string[] = [];
  for (let turn = 1; turn <= 3; turn++) {
    await onAll(phones, (page) => expect(page.getByText(`Игрок ${turn} из 3`)).toBeVisible());
    const waits = await Promise.all(phones.map(({ page }) => page.getByText('Сейчас остальные врут о тебе').isVisible()));
    expect(waits.filter(Boolean)).toHaveLength(1);
    const hero = phones[waits.indexOf(true)]!;
    heroes.push(hero.name);
    const liars = phones.filter((phone) => phone !== hero);
    await expect(field(hero.page)).toHaveCount(0);
    for (const [i, { page }] of liars.entries()) await send(page, `выдумка ${'аб'[i]!.repeat(6)}`);
    await expect(hero.page.getByText('Смотри, кто во что поверил')).toBeVisible();
    // One knows the hero, the other believes the first.
    await choice(liars[0]!.page).filter({ hasText: `правда ${hero.name.toLowerCase()}` }).click();
    await choice(liars[1]!.page).filter({ hasText: 'аааааа' }).click();
    await onAll(phones, (page) => expect(page.locator('.reveal li').last()).toContainText(`правда ${hero.name.toLowerCase()}`));
    await expect(hero.page.getByText('Твои очки: +500')).toBeVisible();
    await next(host!.page).click();
  }
  expect(new Set(heroes).size).toBe(3);
  await expect(guest!.page.getByText('Часть позади')).toBeVisible();
  await next(host!.page).click();

  await onAll(phones, (page) => expect(page.getByRole('heading', { name: 'Финал' })).toBeVisible());
  await next(host!.page).click();
  for (const { page, name } of phones) {
    for (const [i, label] of ['Правда 1', 'Правда 2', 'Ложь'].entries()) await page.getByLabel(label).fill(`${['кот', 'пёс', 'выдумка'][i]} ${name}`);
    await page.getByRole('button', { name: 'Готово' }).click();
  }
  for (let turn = 1; turn <= 3; turn++) {
    await onAll(phones, (page) => expect(page.getByText(`Игрок ${turn} из 3`)).toBeVisible());
    // Before anybody answers: the last answer opens the reveal.
    const isAuthor = await Promise.all(phones.map(({ page }) => page.getByText('Это про тебя').isVisible()));
    for (const { page } of phones.filter((_, i) => !isAuthor[i])) await choice(page).filter({ hasText: 'выдумка' }).click();
    await expect(host!.page.locator('.reveal li').first()).toBeVisible();
    await next(host!.page).click();
  }
  await onAll(phones, (page) => expect(page.getByRole('heading', { name: 'Итоги вечера' })).toBeVisible());
  await expect(guest!.page.getByText('Враньё про нас и финал позади')).toBeVisible();
  await expect(guest!.page.locator('.player-title')).toHaveCount(3);
  await host!.page.getByRole('button', { name: 'Новый вечер про нас' }).click();
  await onAll(phones, (page) => expect(page.getByRole('heading', { name: 'Враньё про нас' })).toBeVisible());
});

test('whose fact: everybody writes on one topic, the author pretends to guess, then everybody sees who it is', async ({ browser }) => {
  const phones = await gather(browser);
  const [host, guest] = phones;
  await host!.page.getByRole('radio', { name: 'Короткая' }).click();
  await expect(host!.page.getByRole('radiogroup', { name: 'Чей факт?' }).getByRole('radio', { name: 'Есть' })).toBeChecked();
  await expect(guest!.page.getByText('Чей факт?: Есть')).toBeVisible();
  await start(host!.page).click();
  await next(host!.page).click();
  await playQuestions(phones);

  const field = (page: Page) => page.getByLabel('Твой факт');
  const topic = (page: Page) => page.locator('.trip-question');
  await onAll(phones, (page) => expect(field(page)).toBeVisible());
  const before = await topic(host!.page).innerText();
  await guest!.page.getByRole('button', { name: 'Другой вопрос' }).click();
  await onAll(phones, async (page) => {
    await expect(topic(page)).not.toHaveText(before);
    await expect(page.getByText('Вопрос заменили')).toBeVisible();
  });
  for (const { page, name } of phones) {
    await field(page).fill(`Тайна: ${name}`);
    await page.getByRole('button', { name: 'Готово' }).click();
  }

  const authors: string[] = [];
  for (let fact = 1; fact <= 4; fact++) {
    await onAll(phones, async (page) => {
      await expect(page.getByText(`Факт ${fact} из 4`)).toBeVisible();
      await expect(choice(page)).toHaveCount(3); // everybody but oneself
    });
    const isAuthor = await Promise.all(phones.map(({ page }) => page.getByText('Это твой факт').isVisible()));
    expect(isAuthor.filter(Boolean)).toHaveLength(1);
    const author = phones[isAuthor.indexOf(true)]!;
    const [first, ...others] = phones.filter((phone) => phone !== author);
    authors.push(author.name);
    await onAll(phones, (page) => expect(page.locator('.fact')).toHaveText(`Тайна: ${author.name}`));
    await choice(author.page).first().click();
    await expect(first!.page.getByText('Ответили: 1 из 4')).toBeVisible();
    // One of the three is wrong.
    await choice(first!.page).filter({ hasText: others[0]!.name }).click();
    for (const { page } of others) await choice(page).filter({ hasText: author.name }).click();
    await onAll(phones, async (page) => {
      const row = page.locator('.reveal li', { hasText: 'Автор' });
      await expect(row).toContainText(author.name);
      await expect(row).toContainText('2 голоса');
      for (const { name } of others) await expect(row).toContainText(name);
    });
    await expect(author.page.getByText('Твои очки: +150')).toBeVisible();
    await expect(first!.page.getByText('Твои очки: 0')).toBeVisible();
    await expect(others[0]!.page.getByText('Твои очки: +500')).toBeVisible();
    await next(host!.page).click();
  }
  expect(new Set(authors).size).toBe(4);
  await onAll(phones, (page) => expect(page.getByText('Остановка позади')).toBeVisible());
});

test('a full trip as it comes: whose fact, jokes, the final, the results', async ({ browser }) => {
  const phones = await gather(browser);
  const [host, guest] = phones;
  await host!.page.getByRole('radio', { name: 'Короткая' }).click();
  await start(host!.page).click();
  const ready = (page: Page) => page.getByRole('button', { name: 'Готово' }).click();

  await onAll(phones, (page) => expect(page.getByText('Остановка 1 из 2')).toBeVisible());
  await next(host!.page).click();
  await playQuestions(phones);
  for (const { page, name } of phones) {
    await page.getByLabel('Твой факт').fill(`Тайна: ${name}`);
    await ready(page);
  }
  for (let fact = 1; fact <= 4; fact++) {
    await onAll(phones, async (page) => {
      await expect(page.getByText(`Факт ${fact} из 4`)).toBeVisible();
      await choice(page).first().click();
    });
    await expect(host!.page.locator('.reveal li', { hasText: 'Автор' })).toBeVisible();
    await next(host!.page).click();
  }
  await expect(guest!.page.getByText('Остановка позади')).toBeVisible();
  await next(host!.page).click();

  await onAll(phones, (page) => expect(page.getByText('Остановка 2 из 2')).toBeVisible());
  await next(host!.page).click();
  await playQuestions(phones);
  await playJokes(phones);
  await expect(guest!.page.getByText('Остановка позади')).toBeVisible();
  await next(host!.page).click();

  await onAll(phones, (page) => expect(page.getByRole('heading', { name: 'Финал' })).toBeVisible());
  await next(host!.page).click();
  for (const { page, name } of phones) {
    for (const label of ['Правда 1', 'Правда 2', 'Ложь']) await page.getByLabel(label).fill(`${label}: ${name}`);
    await ready(page);
  }
  for (let turn = 1; turn <= 4; turn++) {
    await onAll(phones, (page) => expect(page.getByText(`Игрок ${turn} из 4`)).toBeVisible());
    // Before anybody answers: the last answer opens the reveal.
    const isAuthor = await Promise.all(phones.map(({ page }) => page.getByText('Это про тебя').isVisible()));
    for (const { page } of phones.filter((_, i) => !isAuthor[i])) await choice(page).first().click();
    await expect(host!.page.locator('.reveal li', { hasText: '🤥 Ложь' })).toBeVisible();
    await next(host!.page).click();
  }

  await onAll(phones, (page) => expect(page.getByText('Итоги поездки')).toBeVisible());
  await expect(guest!.page.getByText('Позади 2 остановки и 11 вопросов')).toBeVisible();
  await expect(guest!.page.locator('.player-title')).toHaveCount(4);
});

test('"in sync" for two: the lobby, a reload while writing, "the same thing", the percentage', async ({ browser }) => {
  const phones = await gather(browser, NAMES.slice(0, 2));
  const [host, guest] = phones;
  await expect(host!.page.getByText('Вас двое: подойдут «Синхрон» и «Враньё про мир»')).toBeVisible();
  await host!.page.getByRole('radio', { name: 'Синхрон' }).click();
  await expect(guest!.page.getByText('Программа: Синхрон')).toBeVisible();
  await expect(host!.page.getByRole('radiogroup', { name: 'Длина' })).toHaveCount(0);
  await expect(host!.page.getByRole('checkbox', { name: 'Любовь' })).toBeVisible();

  // A third one is too many.
  const third = await openPhone(browser, 'Олег');
  await third.page.goto(host!.page.url());
  await typeName(third.page, third.name);
  await third.page.getByRole('button', { name: 'Войти в комнату' }).click();
  await expect(host!.page.getByText('«Синхрон» — только для двоих')).toBeVisible();
  await expect(start(host!.page)).toBeDisabled();
  await third.page.getByRole('button', { name: 'Выйти из комнаты' }).click();
  await start(host!.page).click();

  const field = (page: Page) => page.getByLabel('Твой ответ');
  const write = async (page: Page, text: string) => {
    await field(page).fill(text);
    await page.getByRole('button', { name: 'Готово' }).click();
  };
  for (let stop = 1; stop <= 3; stop++) {
    await onAll(phones, (page) => expect(page.getByText(`Остановка ${stop} из 3`)).toBeVisible());
    await next(host!.page).click();
    for (let card = 1; card <= 5; card++) {
      await onAll(phones, (page) => expect(page.getByText(`Вопрос ${card} из 7`)).toBeVisible());
      await expect(host!.page.getByRole('button', { name: /Джокер/ })).toHaveCount(0);
      // The first vote of the trip is the only miss of the questions.
      const isMiss = stop === 1 && card === 1;
      await choice(host!.page).first().click();
      await (isMiss ? choice(guest!.page).last() : choice(guest!.page).first()).click();
      await onAll(phones, (page) => expect(page.getByText(isMiss ? 'Не совпало' : 'Совпало!')).toBeVisible());
      await expect(host!.page.getByText('Твои очки')).toHaveCount(0);
      await next(host!.page).click();
    }

    // The same words.
    await onAll(phones, (page) => expect(page.getByText('Вопрос 6 из 7')).toBeVisible());
    if (stop === 1) {
      await field(guest!.page).fill('Палатка');
      await guest!.page.waitForTimeout(1200); // the draft leaves within a second
      await guest!.page.reload();
      await expect(field(guest!.page)).toHaveValue('Палатка');
    }
    await write(guest!.page, 'Палатка');
    await expect(host!.page.getByText('Ответили: 1 из 2')).toBeVisible();
    await expect(host!.page.getByText('Палатка')).toHaveCount(0);
    await write(host!.page, 'палатку');
    await onAll(phones, (page) => expect(page.getByText('Совпало!')).toBeVisible());
    await expect(host!.page.getByRole('button', { name: 'Это одно и то же' })).toHaveCount(0);
    await next(host!.page).click();

    // Other words: on the first stop both agree, then only one does.
    await onAll(phones, (page) => expect(page.getByText('Вопрос 7 из 7')).toBeVisible());
    await write(host!.page, 'авто');
    await write(guest!.page, 'машина');
    await onAll(phones, (page) => expect(page.getByText('Не совпало')).toBeVisible());
    const same = (page: Page) => page.getByRole('button', { name: 'Это одно и то же' });
    await same(host!.page).click();
    await expect(host!.page.getByText('Ждём второго')).toBeVisible();
    await expect(guest!.page.getByText('Миша считает, что это одно и то же')).toBeVisible();
    if (stop === 1) {
      await same(guest!.page).click();
      await onAll(phones, (page) => expect(page.getByText('Совпало!')).toBeVisible());
    }
    await next(host!.page).click();
    await onAll(phones, (page) => expect(page.getByText('Совпало 6 из 7')).toBeVisible());
    await expect(host!.page.getByRole('list', { name: 'Таблица' })).toHaveCount(0);
    await next(host!.page).click();
  }

  await onAll(phones, async (page) => {
    await expect(page.getByRole('heading', { name: 'Итоги «Синхрона»' })).toBeVisible();
    await expect(page.getByText('86%')).toBeVisible();
    await expect(page.getByText('Почти телепаты')).toBeVisible();
    await expect(page.getByText('Совпало 18 из 21')).toBeVisible();
    await expect(page.locator('.player-title')).toHaveCount(0);
  });
  await host!.page.getByRole('button', { name: 'Ещё один «Синхрон»' }).click();
  await onAll(phones, (page) => expect(page.getByText('Остановка 1 из 3')).toBeVisible());
});

test('in other people’s words: a warm-up, an answer of dealt words only, a reload, the battles', async ({ browser }) => {
  const phones = await gather(browser);
  const [host, guest] = phones;
  const setting = (name: string) => host!.page.getByRole('radiogroup', { name });
  await expect(setting('Чужими словами')).toHaveCount(0); // only on a long trip
  await host!.page.getByRole('radio', { name: 'Длинная' }).click();
  await expect(setting('Чужими словами').getByRole('radio', { name: 'Есть' })).toBeChecked();
  // With everything else off every stop ends with this card.
  for (const other of ['Чей факт?', 'Битвы шуток', 'Правда о герое', 'Правда или бред', 'Вырвано из контекста']) await setting(other).getByRole('radio', { name: 'Нет' }).click();
  await expect(guest!.page.getByText('Чужими словами: Есть')).toBeVisible();
  await start(host!.page).click();
  await next(host!.page).click();
  await playQuestions(phones);

  const ready = (page: Page) => page.getByRole('button', { name: 'Готово' });
  await guest!.page.getByLabel('Твой ответ').fill('слишком мало');
  await expect(guest!.page.getByText('Нужно хотя бы пять слов, пока 2')).toBeVisible();
  await expect(ready(guest!.page)).toBeDisabled();
  const own = ['апельсин', 'барабан', 'верблюд', 'гитара'];
  for (const [i, { page }] of phones.entries()) {
    await page.getByLabel('Твой ответ').fill(`${own[i]} гуляет вечером около дома`);
    await ready(page).click();
  }

  const words = (page: Page) => page.getByRole('list', { name: 'Чужие слова' }).getByRole('button');
  const answer = (page: Page) => page.getByRole('list', { name: 'Твой ответ' }).getByRole('button');
  await onAll(phones, (page) => expect(words(page)).toHaveCount(14));
  for (const [i, { page }] of phones.entries()) expect(await words(page).allInnerTexts()).not.toContain(own[i]);

  const { page } = guest!;
  const [first, second] = await words(page).allInnerTexts();
  await words(page).nth(0).click();
  await expect(words(page).nth(0)).toBeDisabled();
  await words(page).nth(1).click();
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'не', exact: true }).last().click();
  await expect(answer(page)).toHaveText([first!, second!, 'не', 'не']);
  await answer(page).nth(0).click();
  await page.getByRole('button', { name: 'Правее' }).click();
  await expect(answer(page)).toHaveText([second!, first!, 'не', 'не']);
  await answer(page).nth(3).click();
  await page.getByRole('button', { name: 'Убрать' }).click();
  await expect(answer(page)).toHaveText([second!, first!, 'не']);
  await page.waitForTimeout(1200); // the draft leaves once a second
  await page.reload();
  await expect(answer(page)).toHaveText([second!, first!, 'не']);
  await ready(page).click();
  await page.getByRole('button', { name: 'Изменить' }).click();
  await expect(answer(page)).toHaveCount(3);
  await ready(page).click();
  for (const other of phones.filter((phone) => phone !== guest)) {
    await words(other.page).nth(2).click();
    await ready(other.page).click();
  }

  const jokes: string[] = [];
  for (let battle = 1; battle <= 2; battle++) {
    await onAll(phones, (p) => expect(p.getByText(`Битва ${battle} из 2`)).toBeVisible());
    await voteInBattle(phones);
    jokes.push(...(await host!.page.locator('.reveal .joke').allInnerTexts()));
    await next(host!.page).click();
  }
  const phrase = `${second} ${first} не`;
  expect(jokes).toContain(phrase.charAt(0).toUpperCase() + phrase.slice(1));
  await expect(page.getByText('Остановка позади')).toBeVisible();
});

test('out of context: an answer, a headline for somebody else’s, a reload, one vote for all the pairs', async ({ browser }) => {
  const phones = await gather(browser);
  const [host, guest] = phones;
  const setting = (name: string) => host!.page.getByRole('radiogroup', { name });
  await host!.page.getByRole('radio', { name: 'Длинная' }).click();
  await host!.page.getByRole('radio', { name: 'С родителями' }).click();
  await expect(setting('Чужими словами')).toBeVisible();
  await expect(setting('Вырвано из контекста')).toHaveCount(0); // not with parents
  await host!.page.getByRole('radio', { name: 'С друзьями' }).click();
  await expect(setting('Вырвано из контекста').getByRole('radio', { name: 'Есть' })).toBeChecked();
  // With everything else off every stop ends with this card.
  for (const other of ['Чей факт?', 'Битвы шуток', 'Правда о герое', 'Правда или бред', 'Чужими словами']) await setting(other).getByRole('radio', { name: 'Нет' }).click();
  await expect(guest!.page.getByText('Вырвано из контекста: Есть')).toBeVisible();
  await start(host!.page).click();
  await next(host!.page).click();
  await playQuestions(phones);

  const ready = (page: Page) => page.getByRole('button', { name: 'Готово' });
  const questions: string[] = [];
  for (const { page, name } of phones) {
    await expect(page.getByLabel('Твой ответ')).toBeVisible();
    questions.push(await page.locator('.trip-question').innerText());
    await page.getByLabel('Твой ответ').fill(`Лучше, чем ничего (${name})`);
    await ready(page).click();
  }
  await onAll(phones, (page) => expect(page.getByLabel('Заголовок')).toBeVisible());
  for (const { page, name } of phones) {
    await expect(page.locator('.fact')).toContainText('Лучше, чем ничего');
    await expect(page.locator('.fact')).not.toContainText(name); // not their own
    // The question of the answer is a surprise.
    for (const [i, question] of questions.entries()) if (phones[i]!.name !== name) await expect(page.getByText(question)).toHaveCount(0);
  }
  const { page } = guest!;
  await page.getByLabel('Заголовок').fill(`Отзыв: ${guest!.name}`);
  await page.waitForTimeout(1200); // the draft leaves once a second
  await page.reload();
  await expect(page.getByLabel('Заголовок')).toHaveValue(`Отзыв: ${guest!.name}`);
  for (const phone of phones) {
    await phone.page.getByLabel('Заголовок').fill(`Отзыв: ${phone.name}`);
    await ready(phone.page).click();
  }

  await onAll(phones, async (p) => {
    await expect(p.getByText('Что смешнее?')).toBeVisible();
    await expect(choice(p)).toHaveCount(4);
    await expect(p.locator('.own-joke')).toHaveCount(2); // one's headline and one's answer
  });
  await onAll(phones, (p) => choice(p).and(p.locator(':enabled')).first().click());
  const rows = page.locator('.reveal li');
  await expect(rows).toHaveCount(4);
  for (const [i, { name }] of phones.entries()) {
    await expect(rows.filter({ hasText: `Отзыв: ${name}` }).locator('.reveal-name')).toContainText(name);
    await expect(page.getByText(`А вопрос был: ${questions[i]}`)).toBeVisible();
  }
  await next(host!.page).click();
  await expect(page.getByText('Остановка позади')).toBeVisible();
});
