import { expect, test, type Page } from '@playwright/test';
import { openPhone, skipRules, typeName } from './phones';

async function joinByLink(page: Page, link: string, name: string) {
  await page.goto(link);
  await typeName(page, name);
  await page.getByRole('button', { name: 'Войти в комнату' }).click();
  await expect(page.getByRole('button', { name: 'Поделиться ссылкой' })).toBeVisible(); // in the lobby
}

const isHostOn = (page: Page) => page.getByRole('button', { name: /Начать.*раунд/ });

// A company: the host pins the room, everyone leaves, and the code still works, with the same settings.
test('the host pins the room for the company; its code works after everyone left', async ({ browser }) => {
  const [misha, anya, oleg] = await Promise.all(['Миша', 'Аня', 'Олег'].map((name) => openPhone(browser, name)));

  await misha!.page.goto('/spy');
  await skipRules(misha!.page);
  await typeName(misha!.page, 'Миша');
  await misha!.page.getByRole('button', { name: 'Создать комнату' }).click();
  await expect(misha!.page).toHaveURL(/\/spy\/[A-Z]{4}$/);
  const link = misha!.page.url();
  const code = link.slice(-4);

  await anya!.page.goto(link);
  await skipRules(anya!.page);
  await joinByLink(anya!.page, link, 'Аня');
  await expect(anya!.page.getByRole('region', { name: 'Компания' })).toHaveCount(0); // only the host pins

  // The host pins the room with a name: everyone sees it, the code is now the company's.
  const company = misha!.page.getByRole('region', { name: 'Компания' });
  await company.getByRole('button', { name: 'Закрепить комнату' }).click();
  await company.getByLabel('Название компании').fill('Пятничные');
  await company.getByRole('button', { name: 'Закрепить', exact: true }).click();
  for (const phone of [misha!, anya!]) {
    await expect(phone.page.getByText('🏠 Пятничные')).toBeVisible();
    await expect(phone.page.getByText('Код компании — он не меняется')).toBeVisible();
  }
  // The pin form is gone: now the owner's panel, and nothing for the others.
  await expect(company.getByRole('heading', { name: 'Твоя компания 🏠' })).toBeVisible();
  await expect(anya!.page.getByRole('region', { name: 'Компания' })).toHaveCount(0);

  // The host picks words mode: the company keeps it.
  const mode = (page: Page) => page.getByRole('radiogroup', { name: 'Режим' });
  await mode(misha!.page).getByRole('radio', { name: 'Слова' }).click();
  await expect(anya!.page.getByText('Режим: Слова')).toBeVisible();

  // Everybody leaves: the room closes, but the company stays.
  for (const phone of [misha!, anya!]) await phone.page.getByRole('button', { name: 'Выйти из комнаты' }).click();

  // Oleg comes first by the same code: the company's room opens again, with Oleg as its host for now.
  await oleg!.page.goto(`/spy/${code}`);
  await skipRules(oleg!.page);
  await joinByLink(oleg!.page, link, 'Олег');
  await expect(oleg!.page.getByText('🏠 Пятничные')).toBeVisible();
  await expect(isHostOn(oleg!.page)).toBeVisible();
  await expect(mode(oleg!.page).getByRole('radio', { name: 'Слова' })).toBeChecked(); // the settings it had

  // Misha's browser holds the owner token: coming back, Misha is the host again.
  await joinByLink(misha!.page, link, 'Миша');
  await expect(isHostOn(misha!.page)).toBeVisible();
  await expect(isHostOn(oleg!.page)).toHaveCount(0);
  await expect(oleg!.page.getByText('Настройки выбирает хост')).toBeVisible();

  // Only the owner may delete the company, and only after confirming.
  await expect(oleg!.page.getByRole('region', { name: 'Компания' })).toHaveCount(0);
  const owner = misha!.page.getByRole('region', { name: 'Компания' });
  await owner.getByRole('button', { name: 'Удалить компанию' }).click();
  await owner.getByRole('button', { name: 'Отмена' }).click(); // changed their mind: nothing happens
  await expect(oleg!.page.getByText('🏠 Пятничные')).toBeVisible();
  await owner.getByRole('button', { name: 'Удалить компанию' }).click();
  await expect(owner.getByText('Удалить «Пятничные» вместе со всей статистикой?')).toBeVisible();
  await owner.getByRole('button', { name: 'Да, удалить' }).click();

  // The room goes on as an ordinary one: no name, and the host may pin it again.
  for (const phone of [misha!, oleg!]) {
    await expect(phone.page.getByText('🏠 Пятничные')).toHaveCount(0);
    await expect(phone.page.getByText('Код комнаты', { exact: true })).toBeVisible();
  }
  await expect(misha!.page.getByRole('button', { name: 'Закрепить комнату' })).toBeVisible();

  // Once everybody leaves, the code no longer works.
  for (const phone of [misha!, oleg!]) await phone.page.getByRole('button', { name: 'Выйти из комнаты' }).click();
  await anya!.page.goto(link);
  await typeName(anya!.page, 'Аня');
  await anya!.page.getByRole('button', { name: 'Войти в комнату' }).click();
  await expect(anya!.page.getByText('Комната не найдена — проверь код')).toBeVisible();
});
