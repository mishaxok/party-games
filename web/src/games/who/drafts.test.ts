import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDrafts, DRAFT_EVERY_MS, LAST_DRAFT_MS } from './drafts';

describe('drafts', () => {
  let sent: string[];
  let arrives: boolean;
  let endsAt: number;
  beforeEach(() => {
    vi.useFakeTimers({ now: 0 });
    [sent, arrives, endsAt] = [[], true, 60_000];
  });
  afterEach(() => vi.useRealTimers());

  const create = () =>
    createDrafts({
      send: (texts) => {
        sent.push(texts.join('|'));
        return Promise.resolve(arrives);
      },
      timeLeft: () => endsAt - Date.now(),
    });

  it('go every second while the player types, the newest text each time', async () => {
    const drafts = create();
    for (let i = 1; i <= 50; i++) {
      drafts.changed([`${i}`]);
      await vi.advanceTimersByTimeAsync(100);
    }
    await vi.advanceTimersByTimeAsync(DRAFT_EVERY_MS);
    expect(sent).toEqual(['10', '20', '30', '40', '50']);
    await vi.advanceTimersByTimeAsync(10 * DRAFT_EVERY_MS);
    expect(sent).toHaveLength(5); // nothing new, nothing sent
  });

  it('the last one leaves before the end', async () => {
    endsAt = 1200;
    const drafts = create();
    drafts.changed(['к']);
    await vi.advanceTimersByTimeAsync(400);
    drafts.changed(['кот']);
    await vi.advanceTimersByTimeAsync(endsAt - LAST_DRAFT_MS - 400);
    expect(sent).toEqual(['кот']);
    drafts.changed(['коты']); // and even later than that
    await vi.advanceTimersByTimeAsync(100);
    expect(sent).toEqual(['кот', 'коты']);
  });

  it('go at once when the page is being left', () => {
    const drafts = create();
    drafts.changed(['кот']);
    drafts.flush();
    drafts.flush();
    expect(sent).toEqual(['кот']);
  });

  it('nothing goes after the answer itself, not even another try', async () => {
    arrives = false;
    const drafts = create();
    drafts.changed(['кот']);
    drafts.flush();
    drafts.changed(['коты']);
    drafts.stop();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(sent).toEqual(['кот']);
  });

  it('without a connection it tries again, but never with an older text', async () => {
    arrives = false;
    const drafts = create();
    drafts.changed(['к']);
    drafts.flush();
    drafts.changed(['кот']);
    await vi.advanceTimersByTimeAsync(DRAFT_EVERY_MS);
    arrives = true;
    await vi.advanceTimersByTimeAsync(10 * DRAFT_EVERY_MS);
    expect(sent).toEqual(['к', 'кот', 'кот']);
  });
});
