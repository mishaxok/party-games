import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PHOTO_LIMITS } from '@party/shared';
import { loadPhoto, sendPhoto } from './api';
import { PhotoAlbum } from './PhotoAlbum';
import { PhotoTaker } from './PhotoTaker';
import { bestThatFits, fitInside } from './shrink';
import { problemText } from './texts';
import { ru } from './texts/ru';

vi.mock('../i18n', () => ({ useLang: () => 'ru' })); // the real one can't render without a browser
afterEach(() => vi.unstubAllGlobals());

const session = { code: 'ABCD', playerId: 'ann', sessionToken: 'secret' };
const photo = new Blob(['photo'], { type: 'image/jpeg' });

describe('shrinking', () => {
  it('makes the longer side 720 and keeps the shape', () => {
    expect(fitInside(4032, 3024)).toEqual({ width: 720, height: 540 });
    expect(fitInside(3024, 4032)).toEqual({ width: 540, height: 720 });
    expect(fitInside(300, 200)).toEqual({ width: 300, height: 200 });
    expect(fitInside(10_000, 1)).toEqual({ width: 720, height: 1 });
  });

  const jpegOf = (size: number) => new Blob([new Uint8Array(size)], { type: 'image/jpeg' });

  it('takes the best quality that the server accepts', async () => {
    expect((await bestThatFits((quality) => Promise.resolve(jpegOf(quality > 0.6 ? PHOTO_LIMITS.bytes + 1 : 1000))))?.size).toBe(1000);
    expect((await bestThatFits(() => Promise.resolve(jpegOf(PHOTO_LIMITS.bytes))))?.size).toBe(PHOTO_LIMITS.bytes);
    expect(await bestThatFits(() => Promise.resolve(jpegOf(PHOTO_LIMITS.bytes + 1)))).toBeNull();
  });

  it('gives up when the browser makes no JPEG', async () => {
    expect(await bestThatFits(() => Promise.resolve(null))).toBeNull();
    expect(await bestThatFits(() => Promise.resolve(new Blob([], { type: 'image/png' })))).toBeNull();
  });
});

describe('the requests', () => {
  function answer(res: Response | Error) {
    const fetch = vi.fn((_url: string, _init: RequestInit) => (res instanceof Error ? Promise.reject(res) : Promise.resolve(res)));
    vi.stubGlobal('fetch', fetch);
    return fetch;
  }

  it('keep the key out of the address', async () => {
    const fetch = answer(Response.json({ id: 'p1' }, { status: 201 }));
    expect(await sendPhoto(session, photo)).toEqual({ ok: true, value: 'p1' });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('/api/photos');
    expect(init).toMatchObject({ method: 'POST', body: photo, headers: { 'Content-Type': 'image/jpeg', Authorization: 'Bearer ABCD.ann.secret' } });
  });

  it('bring a photo', async () => {
    const fetch = answer(new Response('photo'));
    const outcome = await loadPhoto(session, 'p1');
    expect(outcome.ok && (await outcome.value.text())).toBe('photo');
    expect(fetch.mock.calls[0]![0]).toBe('/api/photos/p1');
  });

  it('say what went wrong', async () => {
    answer(Response.json({ error: 'NOT_NOW' }, { status: 409 }));
    expect(await sendPhoto(session, photo)).toEqual({ ok: false, problem: 'NOT_NOW' });
    answer(new Response('<html>Bad gateway</html>', { status: 502 }));
    expect(await sendPhoto(session, photo)).toEqual({ ok: false, problem: 'NETWORK' });
    answer(new TypeError('Failed to fetch'));
    expect(await loadPhoto(session, 'p1')).toEqual({ ok: false, problem: 'NETWORK' });
  });

  it('have words for a problem of a newer server, too', () => {
    expect(problemText(ru, 'RATE_LIMITED')).toBe(ru.problems.tooMany);
    expect(problemText(ru, 'SOMETHING_NEW' as never)).toBe(ru.problems.network);
  });
});

describe('PhotoTaker', () => {
  const show = (sent: string | null) => renderToStaticMarkup(<PhotoAlbum session={session}><PhotoTaker sent={sent} connected /></PhotoAlbum>);

  it('opens the front camera, and says who will see the photo until the first one is sent', () => {
    vi.stubGlobal('localStorage', { getItem: () => null });
    expect(show(null)).toContain('capture="user"');
    expect(show(null)).toContain(ru.take);
    expect(show(null)).toContain(ru.privacy);
    vi.stubGlobal('localStorage', { getItem: () => '1' });
    expect(show(null)).not.toContain(ru.privacy);
  });

  it('shows what is sent, and lets take it anew', () => {
    expect(show('p1')).toContain(ru.sent);
    expect(show('p1')).toContain(ru.retake);
    expect(show('p1')).not.toContain(ru.send + '<');
  });
});
