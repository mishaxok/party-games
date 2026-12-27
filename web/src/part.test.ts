import { describe, expect, it, vi } from 'vitest';
import { loadPart, part, type Browser } from './part';

/** A browser whose tab was reloaded for `reloaded`. `answers`: does the server answer, one by one, then yes. */
function tab({ reloaded = [] as string[], answers = [] as boolean[], canRemember = true } = {}) {
  const marks = new Set(reloaded);
  const env = {
    serverAnswers: vi.fn(async () => answers.shift() ?? true),
    wait: vi.fn(async () => undefined),
    reloadedFor: (id: string) => marks.has(id),
    remember: (id: string) => canRemember && Boolean(marks.add(id)),
    forget: (id: string) => void marks.delete(id),
    reload: vi.fn(),
  } satisfies Browser;
  return { env, marks };
}

/** Fails so many times, then loads. */
const failing = (times: number) =>
  vi.fn(async () => {
    if (times-- > 0) throw new Error('Failed to fetch dynamically imported module');
    return 'screens';
  });

/** The answer, or 'nothing' if there is none: the page is on its way out. */
const answer = (loading: Promise<string>) =>
  Promise.race([loading.catch(() => 'failed'), new Promise((resolve) => setTimeout(resolve, 20, 'nothing'))]);

describe('loadPart', () => {
  it('loads, and tries once more before anything else', async () => {
    const { env } = tab();
    expect(await answer(loadPart('a', failing(0), env))).toBe('screens');
    expect(await answer(loadPart('a', failing(1), env))).toBe('screens');
    expect(env.reload).not.toHaveBeenCalled();
  });

  it('reloads the page when the file is gone, once', async () => {
    const { env, marks } = tab();
    expect(await answer(loadPart('a', failing(99), env))).toBe('nothing');
    expect(env.reload).toHaveBeenCalledTimes(1);
    // The page after the reload: the file is still not there.
    const after = tab({ reloaded: [...marks] });
    expect(await answer(loadPart('a', failing(99), after.env))).toBe('failed');
    expect(after.env.reload).not.toHaveBeenCalled();
  });

  it('may reload again after the next update, when it has loaded in between', async () => {
    const { env, marks } = tab({ reloaded: ['a'] });
    expect(await answer(loadPart('a', failing(0), env))).toBe('screens');
    expect(marks.size).toBe(0);
  });

  it('one part does not wipe the mark of another: together they would reload for ever', async () => {
    const { env, marks } = tab({ reloaded: ['b'] });
    await loadPart('a', failing(0), env);
    expect([...marks]).toEqual(['b']);
    expect(await answer(loadPart('b', failing(99), env))).toBe('failed');
    expect(env.reload).not.toHaveBeenCalled();
  });

  it('waits for the server and never reloads without it', async () => {
    const { env } = tab({ answers: [false, false, false] });
    expect(await answer(loadPart('a', failing(3), env))).toBe('screens');
    expect(env.wait).toHaveBeenCalledTimes(3);
    expect(env.reload).not.toHaveBeenCalled();
  });

  it('does not reload if it could not remember that it did', async () => {
    const { env } = tab({ canRemember: false });
    expect(await answer(loadPart('a', failing(99), env))).toBe('failed');
    expect(env.reload).not.toHaveBeenCalled();
  });
});

describe('part', () => {
  it('is loaded once, whoever asks', async () => {
    const load = failing(0);
    const screens = part('a', load);
    expect(load).not.toHaveBeenCalled();
    await Promise.all([screens.settled(), screens.settled()]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(screens).toMatchObject({ value: 'screens', failed: false });
  });
});
