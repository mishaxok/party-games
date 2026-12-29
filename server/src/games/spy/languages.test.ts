// Players of one room with different languages: the same item for everyone, each in their own.
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PACK_LANGS, type RoomSettings } from '@party/shared';
import { createRoom, newPlayer, setLang, type Player } from '../../core/rooms.js';
import { allTexts, canonical, textIn } from '../../localText.js';
import { loadBuiltinPacks } from '../../packs/builtin.js';
import { roundRecord } from '../../stats/record.js';
import { guessSecret, resultOf, roundOf, startRound, toRoomView, withRound } from './room.fixture.js';
import { itemTranslator, spyCatalog, type LocationSet } from './content.js';
import { newSpySlot, type SpyRoom } from './state.js';
import { defaultSettings } from './settings.js';

const catalog = spyCatalog(loadBuiltinPacks(fileURLToPath(new URL('../../../../content/packs', import.meta.url))));

/** A company's room in the middle of a round: a Russian, a Ukrainian and an English reader. */
function playing(patch: Partial<RoomSettings> = {}, spyId = 'en', customSets: LocationSet[] = []): SpyRoom {
  const players = PACK_LANGS.map((lang) => newPlayer(lang, `Player ${lang}`, 'token', lang));
  const company = { name: 'Друзья', ownerTokenHash: 'hash' };
  const room: SpyRoom = {
    ...createRoom('ABCD', players[0]!, newSpySlot({ ...defaultSettings(catalog), ...patch }, customSets), company),
    players,
  };
  // Deal until the spy is the player the test needs.
  for (;;) {
    const result = startRound(room, 'ru', catalog, 0);
    if (!result.ok) throw new Error(result.error);
    if (roundOf(result.room)!.spyId === spyId) return result.room;
  }
}

function finish(room: SpyRoom, guess: string): SpyRoom {
  const result = guessSecret(room, roundOf(room)!.spyId, guess);
  if (!result.ok) throw new Error(result.error);
  return result.room;
}

describe('a room with three languages', () => {
  it('shows civilians the same location and their role, each in their language', () => {
    const room = playing();
    const { location, roles } = roundOf(room)!;
    expect(new Set(allTexts(location)).size).toBeGreaterThan(1);
    for (const lang of ['ru', 'uk'] as const) {
      expect(toRoomView(room, lang).card).toEqual({
        isSpy: false,
        mode: 'locations',
        location: textIn(location, lang),
        role: textIn(roles[lang]!, lang),
      });
    }
  });

  it("gives the spy the list in the spy's language, alphabetical, and nothing in the others", () => {
    const view = toRoomView(playing(), 'en');
    const card = view.card!;
    if (!card.isSpy) throw new Error('not the spy');
    expect(card.choices).toHaveLength(40);
    expect(card.choices).toContain('Lighthouse');
    expect(card.choices).toEqual([...card.choices!].sort((a, b) => a.localeCompare(b, 'en')));
    // Not even a hint of the translations, only this player's language.
    expect(JSON.stringify({ ...view, company: null })).not.toMatch(/\p{Script=Cyrillic}/u);
  });

  it('puts the category into the language of the spy', () => {
    const room = playing({ difficulty: 'easy', locationSetIds: ['work'] });
    expect(toRoomView(room, 'en').card).toMatchObject({ isSpy: true, category: 'Work' });
  });

  it('follows a player who changes the language in the middle of a round', () => {
    const room = setLang(playing(), 'ru', 'en');
    expect(toRoomView(room, 'ru').card).toMatchObject({ location: textIn(roundOf(room)!.location, 'en') });
  });

  it.each(PACK_LANGS)('counts a guess from the list in %s, whatever the spy reads', (lang) => {
    const room = playing();
    const { location } = roundOf(room)!;
    const after = finish(room, textIn(location, lang));
    expect(resultOf(after)!.winner).toBe('spy');
    for (const reader of PACK_LANGS) {
      const name = textIn(location, reader);
      expect(toRoomView(after, reader).result).toMatchObject({
        location: name,
        outcome: { kind: 'spy-guessed', guess: name },
      });
    }
  });

  it.each([
    ['Хомяк', true],
    ['хом’як', true],
    ["  ХОМ'ЯК ", true],
    ['хомяк', true],
    ['hamster', true],
    ['cat', false],
  ])('typed guess %j about the hamster: %s', (guess, right) => {
    const room = playing({ mode: 'words', difficulty: 'hard' });
    const hamster = catalog.wordSets[0]!.words.find((w) => canonical(w.text) === 'Хомяк')!;
    const after = finish(withRound(room, { ...roundOf(room)!, location: hamster.text }), guess);
    expect(resultOf(after)!.winner).toBe(right ? 'spy' : 'civilians');
    // A wrong guess that is one of the words is translated for the others too.
    const shown = toRoomView(after, 'ru').result!.outcome;
    expect(shown).toMatchObject({ guess: right ? 'Хомяк' : 'Кот' });
  });

  it.each([
    ['Нью-Йорк', 'нью йорк'],
    ['Тикток', 'тик-ток'],
    ['Кока-Кола', 'coca cola'],
    ['Макдоналдс', "mcdonald's"],
    ['Грут', 'грут'],
    ['Pudge', 'пудж'],
    ['AK-47', 'калаш'],
    ['П.Е.К.К.А.', 'пекка'],
    ['Dota 2', 'дота'],
  ])('%s: typed as %j is right', (name, guess) => {
    const room = playing({ mode: 'words', difficulty: 'hard' });
    const word = catalog.wordSets.flatMap((set) => set.words).find((w) => canonical(w.text) === name)!;
    const after = finish(withRound(room, { ...roundOf(room)!, location: word.text }), guess);
    expect(resultOf(after)!.winner).toBe('spy');
    // The other names stay on the server.
    expect(toRoomView(after, 'ru').result!.outcome).toEqual({ kind: 'spy-guessed', guess: name, lastChance: false });
  });

  it('writes one location to the statistics whatever the languages', () => {
    const before = playing();
    const { location, roles, category } = roundOf(before)!;
    const record = roundRecord(before, finish(before, textIn(location, 'en')), 1000)!;
    expect(record).toMatchObject({
      item: canonical(location),
      spyGuess: canonical(location),
      category: canonical(category),
    });
    expect(record.players.find((p) => p.name === 'Player uk')!.role).toBe(canonical(roles.uk!));
    expect(record.packs.map((p) => p.title)).toEqual(['Город', 'Отдых', 'Необычное', 'Работа']);
  });

  it("leaves a player's own pack as it is written", () => {
    const own: LocationSet = {
      id: 'own',
      name: 'Наши места',
      locations: [{ name: 'Гараж Пети', roles: ['Петя', 'Сосед'], category: 'Наши места' }],
    };
    const room = playing({ locationSetIds: ['own'] }, 'ru', [own]);
    const view = toRoomView(room, 'en');
    expect(view.card).toMatchObject({ location: 'Гараж Пети', role: expect.stringMatching(/Петя|Сосед/) });
    expect(view.customSets[0]!.name).toBe('Наши места');
  });

  it("treats a location of the player's own pack with a built-in name as the built-in one", () => {
    const own: LocationSet = {
      id: 'own',
      name: 'Моё',
      locations: [{ name: 'Маяк', roles: ['Чайка'], category: 'Моё' }],
    };
    const settings = { locationSetIds: ['unusual', 'own'] };
    let room = playing(settings, 'en', [own]);
    while (canonical(roundOf(room)!.category) !== 'Моё') room = playing(settings, 'en', [own]);
    const spy = toRoomView(room, 'en').card!;
    expect(spy.isSpy && spy.choices!.filter((c) => c === 'Lighthouse' || c === 'Маяк')).toEqual(['Lighthouse']);
    expect(resultOf(finish(room, 'Lighthouse'))!.winner).toBe('spy');
  });
});

describe('itemTranslator (the statistics page)', () => {
  const translate = itemTranslator(catalog);
  it('knows built-in items by kind; the rest stays as written', () => {
    expect(translate('locations', 'Маяк', 'en')).toBe('Lighthouse');
    expect(translate('words', 'Кот', 'uk')).toBe('Кіт');
    expect(translate('words', 'Маяк', 'en')).toBe('Маяк');
    expect(translate('locations', 'Гараж Пети', 'en')).toBe('Гараж Пети');
  });
});
