import { expect, test, type APIRequestContext } from '@playwright/test';

// What messengers show under a link: they read the page as the server sends it and run no scripts.

const meta = (html: string, name: string) => new RegExp(`<meta property="${name}" content="([^"]*)"`).exec(html)?.[1];
const pageOf = async (request: APIRequestContext, path: string) => (await request.get(path)).text();

test('every address has its own preview, with a picture that opens', async ({ request }) => {
  expect(meta(await pageOf(request, '/'), 'og:title')).toBe('Игры для компании');
  expect(meta(await pageOf(request, '/who'), 'og:title')).toBe('Кто из нас?');
  const room = await pageOf(request, '/who/ABCD');
  expect(meta(room, 'og:title')).toBe('Кто из нас? · комната ABCD');
  expect(room).toContain('<title>Кто из нас? · комната ABCD</title>');

  const picture = await request.get(meta(room, 'og:image')!);
  expect(picture.headers()['content-type']).toBe('image/png');
  const png = await picture.body();
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
});

test('the previews say the same as the cards of the home page', async ({ page, request }) => {
  await page.goto('/');
  for (const path of ['/spy', '/who']) {
    const html = await pageOf(request, path);
    const card = page.locator(`.home-game[href="${path}"]`);
    await expect(card).toContainText(meta(html, 'og:title')!);
    await expect(card).toContainText(meta(html, 'og:description')!);
  }
});
