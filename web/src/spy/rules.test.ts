import { describe, expect, it } from 'vitest';
import { HOW_TO_PLAY_SEEN_KEY, hasSeenHowToPlay, markHowToPlaySeen, SPY_RULES } from './rules';

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

const broken = {
  getItem: () => {
    throw new Error('denied');
  },
  setItem: () => {
    throw new Error('denied');
  },
};

describe('how to play: first visit', () => {
  it('is not seen in a new browser, and is seen after closing', () => {
    const store = memoryStorage();
    expect(hasSeenHowToPlay(store)).toBe(false);
    markHowToPlaySeen(store);
    expect(hasSeenHowToPlay(store)).toBe(true);
    expect(store.getItem(HOW_TO_PLAY_SEEN_KEY)).toBe('1');
  });

  it('shows the rules when storage is missing or throws, and never crashes', () => {
    expect(hasSeenHowToPlay(null)).toBe(false);
    expect(hasSeenHowToPlay(broken)).toBe(false);
    expect(() => markHowToPlaySeen(broken)).not.toThrow();
    expect(() => markHowToPlaySeen(null)).not.toThrow();
  });
});

describe('how to play: cards', () => {
  it('has 4–5 short cards with unique titles', () => {
    expect(SPY_RULES.length).toBeGreaterThanOrEqual(4);
    expect(SPY_RULES.length).toBeLessThanOrEqual(5);
    expect(new Set(SPY_RULES.map((c) => c.title)).size).toBe(SPY_RULES.length);
    for (const card of SPY_RULES) expect(card.text.length).toBeLessThanOrEqual(160);
  });
});
