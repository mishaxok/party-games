import { describe, expect, it, vi } from 'vitest';
import type { SpyRoomView } from '@party/shared';
import { en } from '../../i18n/en';
import { spyScreens } from './screens';

vi.mock('../../room/socket', () => ({})); // the real one connects as soon as it is imported

/** As the server sends it: what the game shows is in `game`. */
const room = (phase: SpyRoomView['phase'], roundNumber: number, game: Partial<SpyRoomView['game']> = {}): SpyRoomView => ({
  code: 'ABCD',
  players: [],
  phase,
  company: null,
  game: {
    id: 'spy',
    settings: { mode: 'words', difficulty: 'hard', online: true, roundMinutes: 8, locationSetIds: [], wordSetIds: [] },
    roundNumber,
    round: null,
    result: null,
    card: null,
    customSets: [],
    customWordSets: [],
    ...game,
  },
});

describe('"Spy" for the common screens', () => {
  it('starts the first round, then new ones', () => {
    expect(spyScreens.startLabel(en, room('lobby', 0))).toBe(en.lobby.start);
    expect(spyScreens.startLabel(en, room('lobby', 1))).toBe(en.lobby.startNew);
  });

  it('tells the rules of the room it is in, outside a room the basic ones', () => {
    const inside = spyScreens.rules(en, room('lobby', 0));
    expect(inside.label).toBe([en.settings.modes.words, en.settings.difficulties.hard, en.settings.online].join(' · '));
    expect(inside.cards[0]!.text).toBe(en.rules.spyText.words);
    const outside = spyScreens.rules(en, null);
    expect(outside.label).toBeUndefined();
    expect(outside.cards[0]!.text).toBe(en.rules.spyText.locations);
  });

  it('hears a round begin and end, and nothing on coming in', () => {
    expect(spyScreens.cue(null, room('playing', 1), 'a')).toBeNull();
    expect(spyScreens.cue(room('lobby', 0), room('playing', 1), 'a')).toBe('start');
    expect(spyScreens.cue(room('playing', 1), room('results', 1), 'a')).toBe('results');
  });

  it('tells everyone alike that the spy is voted out, once', () => {
    const at = (spyId: string | null) => {
      const lastChance = spyId && { endsAt: 1, spyId, spyName: 'A' };
      return room('playing', 1, { round: { askerId: 'a', askingId: null, waitingForId: null, lastChance } as SpyRoomView['game']['round'] });
    };
    for (const player of ['a', 'b']) {
      expect(spyScreens.cue(at(null), at('a'), player)).toBe('reveal');
      expect(spyScreens.cue(at('a'), at('a'), player)).toBeNull();
      expect(spyScreens.cue(null, at('a'), player)).toBeNull(); // a reload
    }
  });

  it('calls the player being asked, and nobody again when the turn passes to them', () => {
    const at = (askerId: string, askingId: string | null) =>
      room('playing', 1, { round: { askerId, askingId, waitingForId: null } as SpyRoomView['game']['round'] });
    expect(spyScreens.cue(at('a', null), at('a', 'b'), 'b')).toBe('turn');
    expect(spyScreens.cue(at('a', null), at('a', 'b'), 'c')).toBeNull();
    for (const player of ['a', 'b', 'c']) expect(spyScreens.cue(at('a', 'b'), at('b', null), player)).toBeNull();
  });
});
