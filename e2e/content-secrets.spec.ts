import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

// The questions of "Кто из нас?" and the true answers stay on the server: whoever opens the site's
// files must not find them there.

const root = fileURLToPath(new URL('..', import.meta.url));

/** Every text of the content that is long enough not to be found by chance. */
function textsOf(value: unknown): string[] {
  if (typeof value === 'string') return / /.test(value) && value.length >= 20 ? [value] : [];
  return typeof value === 'object' && value !== null ? Object.values(value).flatMap(textsOf) : [];
}

test('the built site has none of the questions', () => {
  const dist = join(root, 'web/dist');
  const site = readdirSync(dist, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(js|css|html|json|webmanifest|map)$/.test(file))
    .map((file) => readFileSync(join(dist, file), 'utf8'))
    .join('\n');
  expect(site).toContain('Создать комнату'); // the site's own texts are readable in it, so the others would be

  const files = readdirSync(join(root, 'content/who'));
  expect(files.sort()).toEqual(['content.en.json', 'content.ru.json', 'content.uk.json']);
  for (const file of files) {
    const texts = textsOf(JSON.parse(readFileSync(join(root, 'content/who', file), 'utf8')));
    expect(texts.length, file).toBeGreaterThan(500);
    expect(texts.filter((text) => site.includes(text)), file).toEqual([]);
  }
});

test('the server does not hand the file out', async ({ request }) => {
  for (const path of ['/content/who/content.ru.json', '/content/who/content.uk.json', '/content/who/content.en.json', '/who/content.ru.json', '/..%2f..%2fcontent/who/content.ru.json']) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(404);
    expect(await response.text(), path).not.toContain('night-train');
  }
});
