import { describe, expect, it } from 'vitest';
import {
  HOW_TO_PLAY_SEEN_KEY,
  hasSeenHowToPlay,
  markHowToPlaySeen,
  rulesLabel,
  spyHintText,
  spyRules,
} from './rules';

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
  const all = (['locations', 'words'] as const).flatMap((mode) =>
    (['easy', 'normal', 'hard'] as const).map((difficulty) => [mode, difficulty] as const),
  );

  it.each(all.flatMap(([m, d]) => [[m, d, false], [m, d, true]] as const))(
    'has 4–5 short cards with unique titles (%s, %s, online: %s)',
    (mode, difficulty, online) => {
      const cards = spyRules(mode, difficulty, online);
      expect(cards.length).toBeGreaterThanOrEqual(4);
      expect(cards.length).toBeLessThanOrEqual(5);
      expect(new Set(cards.map((c) => c.title)).size).toBe(cards.length);
      for (const card of cards) expect(card.text.length).toBeLessThanOrEqual(160);
    },
  );

  it("tells the rules of the room's mode and difficulty", () => {
    expect(spyRules().map((c) => c.text).join(' ')).toContain('Шпион видит список локаций.');
    const words = spyRules('words').map((c) => c.text).join(' ');
    expect(words).toContain('слово');
    expect(words).not.toContain('локаци');
    expect(spyRules('locations', 'hard').map((c) => c.text).join(' ')).toContain('Вписать локацию');
    expect(spyRules('locations', 'normal', true).map((c) => c.text).join(' ')).toContain('напиши вопрос');
    expect(spyRules('locations', 'normal', false).map((c) => c.text).join(' ')).toContain('вслух');
  });
});

describe('how to play: a card for each choice of the room', () => {
  const titles = (...args: Parameters<typeof spyRules>) => spyRules(...args).map((c) => c.title);
  const card = (title: string, ...args: Parameters<typeof spyRules>) =>
    spyRules(...args).find((c) => c.title === title)?.text;

  it('explains the chosen difficulty on its own card', () => {
    expect(titles('locations', 'easy')).toContain('Сложность «Лёгкий»');
    expect(titles('words', 'normal')).toContain('Сложность «Обычный»');
    expect(card('Сложность «Хардкор»', 'words', 'hard')).toBe(
      'Шпион не видит ничего и вписывает слово сам. Вписать слово можно один раз, в любой момент: угадал — победил, нет — победа мирных.',
    );
    expect(card('Сложность «Обычный»', 'locations', 'normal')).toContain('Назвать локацию можно один раз');
  });

  it('explains the words mode: one word for all but the spy', () => {
    expect(card('Один из вас — шпион', 'words')).toContain('одно и то же слово');
    expect(card('Один из вас — шпион', 'locations')).toContain('локацию и роль в ней');
  });

  it('explains taking turns live or online', () => {
    expect(titles('locations', 'normal', false)).toContain('Спрашивайте вслух по очереди');
    expect(titles('locations', 'normal', true)).toContain('Пишите вопросы по очереди');
  });

  it("names the room's choices in one line", () => {
    expect(rulesLabel('words', 'hard', true)).toBe('Слова · Хардкор · Онлайн');
    expect(rulesLabel('locations', 'normal', false)).toBe('Локации · Обычный · Вживую');
  });
});

describe('what the spy sees, in words', () => {
  it.each([
    ['locations', 'easy', 'Шпион видит список локаций и категорию загаданной локации.'],
    ['locations', 'normal', 'Шпион видит список локаций.'],
    ['locations', 'hard', 'Шпион не видит ничего и вписывает локацию сам.'],
    ['words', 'easy', 'Шпион видит список слов и категорию слова.'],
    ['words', 'normal', 'Шпион видит категорию слова и вписывает ответ сам.'],
    ['words', 'hard', 'Шпион не видит ничего и вписывает слово сам.'],
  ] as const)('%s on %s', (mode, difficulty, text) => {
    expect(spyHintText(mode, difficulty)).toBe(text);
  });
});
