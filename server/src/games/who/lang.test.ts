// The language of the questions: one for the room, whatever language each player reads the site in.
import { WHO_LANGS, WHO_PROGRAMS, type WhoLang } from '@party/shared';
import { describe, expect, it } from 'vitest';
import { contents, Table, who } from './table.fixture.js';

/** Everything of the game's own that phones are shown on a whole trip. */
function shownOn(table: Table): string {
  const seen: string[] = [];
  table.playUntil(() => {
    seen.push(...table.ids.map((id) => JSON.stringify(table.view(id).game)));
    return false;
  });
  return seen.join('\n');
}

const textsOf = (value: unknown): string[] =>
  typeof value === 'string' ? [value] : typeof value === 'object' && value !== null ? Object.values(value).flatMap(textsOf) : [];

/** Long enough not to be found in another text by chance. */
const longTexts = (lang: WhoLang) => textsOf(contents[lang]).filter((text) => text.length >= 20 && !/[{}]/.test(text));

describe('the language of the questions', () => {
  it('is the host’s at first, Russian if there are no questions in it', () => {
    expect(who.newSlot('uk').settings.lang).toBe('uk');
    expect(who.newSlot('ru').settings.lang).toBe('ru');
  });

  it('only a language there is', () => {
    const table = new Table();
    expect(table.change({ lang: 'de' })).toBe('INVALID_SETTINGS');
    expect(table.change({ lang: 'uk' })).toBe('ok');
    expect(table.view().game.settings.lang).toBe('uk');
  });

  const evenings = WHO_PROGRAMS.flatMap((program) => (['uk', 'en'] as const).map((lang) => [program, lang] as const));
  it.each(evenings)('every text of an evening is in it: %s, %s', (program, lang) => {
    const table = new Table(program === 'sync' ? 2 : 4, { program, length: 'long', lang });
    expect(table.start()).toBe('ok');
    const shown = shownOn(table);
    const russian = new Set(longTexts('ru'));
    for (const text of longTexts(lang)) russian.delete(text);
    expect([...russian].filter((text) => shown.includes(text))).toEqual([]);
    expect(longTexts(lang).some((text) => shown.includes(text))).toBe(true);
  });

  it('what the room has seen in one language is not new in another', () => {
    const table = new Table(4, { length: 'short' });
    table.start();
    table.finish();
    const seen = table.room.game.memory.seenCards;
    expect(seen.length).toBeGreaterThan(0);
    expect(table.send('p1', { type: 'toLobby' })).toBe('ok');
    table.change({ lang: 'uk' });
    table.start();
    expect(seen).not.toContain(table.trip.plan[0]!.cards[0]!.id);
  });

  it('every language has a file', () => {
    expect(Object.keys(contents).sort()).toEqual([...WHO_LANGS].sort());
  });
});
