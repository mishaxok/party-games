import { readFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { describe, expect, it } from 'vitest';
import { GAMES } from '@party/shared';
import { originOf, previewOf, withPreview } from './linkPreview.js';

const page = readFileSync(new URL('../../web/index.html', import.meta.url), 'utf8');

describe('the preview of a link', () => {
  it('is the site on the home page and on an unknown one', () => {
    expect(previewOf('/').title).toBe('Игры для компании');
    expect(previewOf('/nope').title).toBe('Игры для компании');
  });

  it.each(GAMES)('tells about the game on $path', ({ path }) => {
    const { title, description } = previewOf(path);
    expect(title).not.toBe(previewOf('/').title);
    expect(previewOf(`${path}/`)).toEqual({ title, description });
    expect(previewOf(`${path}/ABCD/stats`)).toEqual({ title, description });
  });

  it('calls to the room by its code', () => {
    expect(previewOf('/who/ABCD')).toEqual({ title: 'Кто из нас? · комната ABCD', description: 'Тебя зовут играть' });
    expect(previewOf('/spy/abcd').title).toBe('Шпион · комната ABCD');
  });

  it.each(['/who/ABC', '/who/ABCDE', '/who/AB1D', '/who/АВСД', '/who/%41BCD', '/who/<script>alert(1)', '/who/"><b>'])(
    'takes no code from %s',
    (path) => {
      const html = withPreview(page, path, null);
      expect(html).toContain('<title>Кто из нас?</title>');
      expect(html).not.toMatch(/комната|alert|<b>/);
    },
  );
});

describe('the page with a preview', () => {
  it('never repeats a script from the address', () => {
    const html = withPreview(page, '/who/<script>alert(1)</script>', null);
    expect(html).toContain('<title>Игры для компании</title>');
    expect(html).not.toContain('alert');
  });

  it('has one title and one description, and the rest as it was', () => {
    const html = withPreview(page, '/who/ABCD', 'https://play.example');
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html.match(/name="description"/g)).toHaveLength(1);
    expect(html).toContain('<meta property="og:title" content="Кто из нас? · комната ABCD" />');
    expect(html).toContain('<meta property="og:image" content="https://play.example/preview.png" />');
    expect(html).toContain('<div id="root"></div>');
  });

  it('goes without the picture when the address of the site is not known', () => {
    expect(withPreview(page, '/', null)).not.toContain('og:image');
  });
});

describe('the address of the site', () => {
  const origin = (headers: IncomingMessage['headers']) => originOf({ headers } as IncomingMessage);

  it('comes from the request', () => {
    expect(origin({ host: 'localhost:3000' })).toBe('http://localhost:3000');
    expect(origin({ host: 'play.example', 'x-forwarded-proto': 'https' })).toBe('https://play.example');
  });

  it.each([undefined, '', '"><script>', 'a b', 'x/y'])('is unknown with the host %j', (host) => {
    expect(origin({ host })).toBeNull();
  });
});
