// Helpers for E2E tests with several players: one browser context per phone.
import { test as base, expect, type Browser, type BrowserContext, type Page, type WebSocketRoute } from '@playwright/test';

/**
 * Every test is a home of its own for the server's limits (server/src/guard.ts), as if it came
 * through Cloudflare; otherwise all tests together would look like one very busy address.
 */
let home = 0;
const homeHeaders = () => ({ 'cf-connecting-ip': `10.0.${home >> 8}.${home & 255}` });

/** What the browser blocked by the Content-Security-Policy during the current test. */
export const cspViolations: string[] = [];

/** Listens on every page of the context, those opened later too. */
async function watchCsp(context: BrowserContext) {
  await context.exposeFunction('reportCspViolation', (text: string) => void cspViolations.push(text));
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      const report = (window as unknown as { reportCspViolation(text: string): void }).reportCspViolation;
      report(`${e.effectiveDirective} blocked ${e.blockedURI} on ${location.pathname}`);
    });
  });
}

/** Playwright's `test` that also fails if a page broke the Content-Security-Policy. Use it in every spec. */
export const test = base.extend<{ noCspViolations: void }>({
  context: async ({ context }, use) => {
    await context.setExtraHTTPHeaders(homeHeaders());
    await watchCsp(context);
    await use(context);
  },
  noCspViolations: [
    async ({}, use) => {
      cspViolations.length = 0;
      home++;
      await use();
      expect(cspViolations, 'Content-Security-Policy violations').toEqual([]);
    },
    { auto: true },
  ],
});

export interface Phone {
  name: string;
  page: Page;
  /** Every Socket.IO frame the server sent to this phone. */
  frames: string[];
}

/**
 * What a player saw. Locations: the location and a role. Words: the word as `location` and no
 * role (''); the spy sees the word's category.
 */
export type SeenCard = { isSpy: true; category: string } | { isSpy: false; location: string; role: string };

export async function openPhone(browser: Browser, name: string): Promise<Phone> {
  const context = await browser.newContext({ extraHTTPHeaders: homeHeaders() });
  await watchCsp(context);
  const page = await context.newPage();
  const frames: string[] = [];
  page.on('websocket', (ws) => {
    ws.on('framereceived', ({ payload }) => frames.push(String(payload)));
  });
  // Voting asks "are you sure?": say yes like a player would.
  page.on('dialog', (dialog) => void dialog.accept());
  return { name, page, frames };
}

/**
 * What the server has sent to this phone, without the pack called like the word. The list of packs is
 * public, and a few words are names of packs too ("Minecraft" has a pack of its own): that is no leak.
 */
export const trafficWithoutPack = ({ frames }: Phone, word: string) =>
  frames.join('\n').replaceAll(`"name":${JSON.stringify(word)},"wordCount":`, '');

export const rules = (page: Page) => page.getByRole('dialog', { name: 'Как играть' });

/** Opens the rules with the "?" button, reads them to the end and closes. */
export async function readRules(page: Page) {
  await page.getByRole('button', { name: 'Как играть' }).click();
  await expect(rules(page)).toBeVisible();
  while (await page.getByRole('button', { name: 'Дальше' }).isVisible()) {
    await page.getByRole('button', { name: 'Дальше' }).click();
  }
  await page.getByRole('button', { name: 'Понятно, играем!' }).click();
  await expect(rules(page)).toBeHidden();
}

export async function typeName(page: Page, name: string) {
  await page.getByLabel('Твоё имя').fill(name);
}

/** Holds a finger on the card, reads it, lets go. */
export async function peekCard(page: Page): Promise<SeenCard> {
  const card = page.getByRole('button', { name: /Твоя карточка/ });
  await card.hover();
  await page.mouse.down();
  const content = page.locator('.reveal-content');
  await expect(content).toBeVisible();
  const spy = await content.getByText('Ты шпион').count();
  const role = content.locator('.card-role');
  const roleText = (await role.count()) ? (await role.innerText()).trim() : '';
  const seen: SeenCard = spy
    ? { isSpy: true, category: roleText }
    : { isSpy: false, location: (await content.locator('.card-title').innerText()).trim(), role: roleText };
  await page.mouse.up();
  await expect(content).toBeHidden(); // let go = the card is covered again
  return seen;
}

/** The first phone creates a room, the others come in by its link. Everybody ends up in the lobby. */
export async function gatherInRoom([host, ...guests]: Phone[]) {
  await host!.page.goto('/spy');
  await typeName(host!.page, host!.name);
  await host!.page.getByRole('button', { name: 'Создать комнату' }).click();
  await expect(host!.page).toHaveURL(/\/spy\/[A-Z]{4}$/);
  for (const guest of guests) {
    await guest.page.goto(host!.page.url());
    await typeName(guest.page, guest.name);
    await guest.page.getByRole('button', { name: 'Войти в комнату' }).click();
    await expect(guest.page.getByText('Настройки выбирает хост')).toBeVisible();
  }
}

/** "Кто из нас?" from the lobby: the shortest trip there is, to its results. */
export async function playShortestTrip(phones: Phone[]) {
  const host = phones[0]!.page;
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
}

/** Everyone's card in the round that is on now, by the player's name. */
export async function peekCards(phones: Phone[]): Promise<Map<string, SeenCard>> {
  const cards = new Map<string, SeenCard>();
  for (const phone of phones) cards.set(phone.name, await peekCard(phone.page));
  return cards;
}

/** A player's row in the list of players (the asker has another list with names: whom to ask). */
export const playerRow = (page: Page, name: string) => page.locator('.players').getByRole('listitem').filter({ hasText: name });

export interface Network {
  /** Breaks the live connection; the page may connect again at once. */
  cut: () => Promise<void>;
  /** Breaks it and lets no new one through, like a phone in a tunnel. */
  drop: () => Promise<void>;
  restore: () => Promise<void>;
}

/**
 * A network that can be lost. Call before the page opens the site. Playwright's setOffline alone
 * is not enough: it blocks new requests, but an open WebSocket goes on working.
 */
export async function unreliableNetwork(page: Page): Promise<Network> {
  let down = false;
  const live: { phone: WebSocketRoute; server: WebSocketRoute }[] = [];
  await page.routeWebSocket(/\/socket\.io\//, (phone) => {
    if (down) return void phone.close();
    live.push({ phone, server: phone.connectToServer() });
  });
  async function cut() {
    for (const { phone, server } of live.splice(0)) await Promise.all([phone.close(), server.close()]);
  }
  return {
    cut,
    async drop() {
      down = true;
      await page.context().setOffline(true);
      await cut();
    },
    async restore() {
      down = false;
      await page.context().setOffline(false);
    },
  };
}
