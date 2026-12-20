import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PackInput } from '@party/shared';
import { createPack, PackRequestError } from './api';

/** A browser's localStorage, enough for the owner token. */
function memoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const items = new Map<string, string>();
  return { getItem: (k) => items.get(k) ?? null, setItem: (k, v) => void items.set(k, v) };
}

const PACK: PackInput = { type: 'words', title: 'Слова', lang: 'ru', items: [] };

/** What createPack threw (it must throw). */
async function failure(): Promise<PackRequestError> {
  const error = await createPack(PACK).catch((e: unknown) => e);
  if (!(error instanceof PackRequestError)) throw new Error(`expected a PackRequestError, got ${String(error)}`);
  return error;
}

function answer(status: number, body: unknown) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
}

describe('pack API errors as a player reads them', () => {
  beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));
  afterEach(() => vi.unstubAllGlobals());

  it('tells how long to wait after too many changes', async () => {
    answer(429, { error: 'RATE_LIMITED', retryAfter: 330 });
    expect((await failure()).message).toBe('Слишком много изменений подряд — попробуй через 6 минут');
    answer(429, { error: 'RATE_LIMITED', retryAfter: 20 });
    expect((await failure()).message).toBe('Слишком много изменений подряд — попробуй через 1 минуту');
    answer(429, { error: 'RATE_LIMITED', retryAfter: 150 });
    expect((await failure()).message).toBe('Слишком много изменений подряд — попробуй через 3 минуты');
    // An older server without the time: still a clear text.
    answer(429, { error: 'RATE_LIMITED' });
    const old = await failure();
    expect(old.code).toBe('RATE_LIMITED');
    expect(old.message).toBe('Слишком много изменений подряд — подожди до 10 минут');
  });

  it('keeps the problems of an invalid pack and survives a body that is not JSON', async () => {
    answer(400, { error: 'INVALID', issues: [{ path: 'title', message: 'Название: пусто' }] });
    const invalid = await failure();
    expect(invalid.message).toBe('Пак не прошёл проверку');
    expect(invalid.issues).toHaveLength(1);

    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>Bad gateway</html>', { status: 502 })));
    expect((await failure()).code).toBe('BAD_REQUEST');

    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));
    expect((await failure()).code).toBe('NETWORK');
  });
});
