import { describe, expect, it, vi } from 'vitest';
import { WHO_THEMES, type WhoErrorCode, type WhoRoomView } from '@party/shared';
import { ru as common } from '../../i18n/ru';
import { whoError } from './actions';
import { startHint } from './hint';
import { whoScreens } from './screens';
import { getWhoTexts } from './texts';
import { en as texts } from './texts/en';
import { ru } from './texts/ru';
import { verdictOf } from './Sync';

vi.mock('../../room/socket', () => ({})); // the real one connects as soon as it is imported

const room = (game: Partial<WhoRoomView['game']> = {}): WhoRoomView => ({
  code: 'ABCD',
  players: [],
  phase: 'lobby',
  company: null,
  game: {
    id: 'who',
    settings: { program: 'trip', jokes: true, whose: true, facts: true, heroTruth: true, remix: true, context: true, camera: true, packIds: [], final: true, finalCard: 'twoTruths', length: 'normal', level: 1, themes: [...WHO_THEMES], pace: 'normal', lang: 'ru', anonymous: false },
    tripNumber: 0,
    stopsAvailable: 13,
    avatars: {},
    line: null,
    ownPacks: [],
    adults: null,
    trip: null,
    results: null,
    ...game,
  },
});

describe('"Кто из нас?" for the common screens', () => {
  it('starts a trip, then a new one', () => {
    expect(whoScreens.startLabel(common, room())).toBe(getWhoTexts().start);
    expect(whoScreens.startLabel(common, room({ tripNumber: 1 }))).toBe(getWhoTexts().startNew);
  });

  it('says what the start waits for: the themes first, then 18+', () => {
    const adults = { confirmed: 2, total: 3, mine: true };
    expect(startHint(texts, room(), true)).toEqual({ text: texts.ready });
    expect(startHint(texts, room(), false)).toEqual({ text: texts.waitHost });
    expect(startHint(texts, room({ adults }), true)).toEqual({ text: '18+ · Confirmed: 2 of 3', blocked: true });
    expect(startHint(texts, room({ adults: { ...adults, confirmed: 3 } }), true).blocked).toBeUndefined();
    expect(startHint(texts, room({ adults, stopsAvailable: 3 }), true)).toEqual({ text: texts.settings.fewStops(3, 4), blocked: true });
  });

  it('an evening of jokes has its own words, and themes do not matter', () => {
    const jokes = room({ settings: { ...room().game.settings, program: 'jokes' }, stopsAvailable: 0 });
    expect(whoScreens.startLabel(common, jokes)).toBe(getWhoTexts().evening.start);
    expect(startHint(texts, jokes, true)).toEqual({ text: texts.evening.ready });
    expect(whoScreens.rules(common, jokes).cards).toBe(getWhoTexts().jokes.rules);
    expect(whoScreens.rules(common, null).cards).toBe(getWhoTexts().rules);
    // What the players see on such an evening has no trip or stops in it.
    expect(JSON.stringify([ru.evening, ru.jokes, ru.lies, ru.aboutUs, ru.quip, ru.truth])).not.toMatch(/поезд|остановк|джокер/i);
  });

  it('an evening of lies has its own words, and two are enough for it', () => {
    const lies = room({ settings: { ...room().game.settings, program: 'lies' }, tripNumber: 1, stopsAvailable: 0 });
    expect(whoScreens.startLabel(common, lies)).toBe(getWhoTexts().lies.startNew);
    expect(startHint(texts, lies, false)).toEqual({ text: texts.evening.waitHost });
    expect(whoScreens.rules(common, lies).cards).toBe(getWhoTexts().lies.rules);
    expect(whoScreens.minPlayers!(lies)).toBe(2);
    expect(whoScreens.minPlayers!(room())).toBe(3);
  });

  it('an evening of lies about us has its own words, and needs three', () => {
    const us = room({ settings: { ...room().game.settings, program: 'aboutUs' }, tripNumber: 1, stopsAvailable: 0 });
    expect(whoScreens.startLabel(common, us)).toBe(getWhoTexts().aboutUs.startNew);
    expect(startHint(texts, us, true)).toEqual({ text: texts.evening.ready });
    expect(whoScreens.rules(common, us).cards).toBe(getWhoTexts().aboutUs.rules);
    expect(whoScreens.minPlayers!(us)).toBe(3);
  });

  it('"in sync" is for two exactly, and waits for its three stops', () => {
    const sync = (players: number, stopsAvailable = 13) => ({
      ...room({ settings: { ...room().game.settings, program: 'sync', length: 'long' }, stopsAvailable }),
      players: Array.from({ length: players }, (_, i) => ({ id: `p${i}`, name: `P${i}`, isHost: i === 0, connected: true })),
    });
    expect(whoScreens.minPlayers!(sync(1))).toBe(2);
    expect(startHint(texts, sync(2), true)).toEqual({ text: texts.ready });
    expect(startHint(texts, sync(3), true)).toEqual({ text: texts.errors.TOO_MANY_PLAYERS, blocked: true });
    expect(startHint(texts, sync(2, 3), true).blocked).toBeUndefined();
    expect(startHint(texts, sync(2, 2), true)).toEqual({ text: texts.settings.fewStops(2, 3), blocked: true });
    expect(whoScreens.startLabel(common, sync(2))).toBe(getWhoTexts().start);
    expect(whoScreens.rules(common, sync(2)).cards).toBe(getWhoTexts().sync.rules);
  });

  it('the words for the percentage: up to 40, 70, 90, and above', () => {
    expect([0, 40, 41, 70, 71, 90, 91, 100].map(verdictOf)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });

  it('has words of its own for every refusal, and no word of a round or the spy', () => {
    const codes: Record<WhoErrorCode, true> = {
      NOT_IN_ROOM: true, NOT_HOST: true, NOT_ENOUGH_PLAYERS: true, GAME_IN_PROGRESS: true, NO_GAME: true, NO_RESULTS: true,
      INVALID_ACTION: true, NOT_ENOUGH_STOPS: true, TOO_MANY_PLAYERS: true, NOT_ALL_ADULTS: true, STEP_OVER: true, TOO_EARLY: true, INVALID_ANSWER: true, NO_JOKER: true,
      SWAP_OVER: true, SWAP_USED: true, NO_OTHER_CARD: true,
    };
    for (const code of [...Object.keys(codes), 'NO_RESPONSE', 'SOMETHING_NEW']) {
      expect(whoError(common, ru, code), code).toMatch(/\S/);
      expect(whoError(common, ru, code), code).not.toMatch(/раунд|шпион/i);
    }
    expect(whoError(common, ru, 'NOT_ENOUGH_PLAYERS')).toBe('Игроков мало — позови ещё');
  });
});
