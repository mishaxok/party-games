import { describe, expect, it } from 'vitest';
import { contextOf } from '../../core/game.js';
import { createRoom } from '../../core/rooms.js';
import { player, testCatalog } from './catalog.fixture.js';
import { spyGame } from './definition.js';
import { castVote, endRound, join, roundOf, startRound, toRoomView } from './room.fixture.js';
import type { SpyRoom } from './state.js';

const NOW = 1_800_000_000_000;
const spy = spyGame(testCatalog);

function lobby(count: number): SpyRoom {
  let room = createRoom('ABCD', player('p0', 'P0'), spy.newSlot('ru'));
  for (let i = 1; i < count; i++) {
    const joined = join(room, player(`p${i}`, `P${i}`));
    if (!joined.ok) throw new Error(joined.error);
    room = joined.room;
  }
  return room;
}

function playing(): SpyRoom {
  const started = startRound(lobby(4), 'p0', testCatalog, NOW);
  if (!started.ok) throw new Error(started.error);
  return started.room;
}

describe('"Spy" as a game of the platform', () => {
  it('says itself whether it can start', () => {
    const can = (room: SpyRoom) => spy.canStart(room.game, contextOf(room, NOW));
    expect(can(lobby(2))).toEqual({ ok: false, error: 'NOT_ENOUGH_PLAYERS' });
    expect(can(lobby(3))).toEqual({ ok: true });
    expect(can(playing())).toEqual({ ok: false, error: 'GAME_IN_PROGRESS' });
  });

  it('has no deadline until the last chance: its timer only shows the time', () => {
    for (const room of [lobby(3), playing()]) expect(spy.deadline(room.game, contextOf(room, NOW + 1e9))).toBeNull();
  });

  it('goes on as it was when the time is over or a phone is offline', () => {
    const room = playing();
    const ctx = contextOf(room, NOW + 1e9);
    const { spyId, askerId } = roundOf(room)!;
    for (const action of [
      { type: 'timeout' },
      { type: 'playerOffline', playerId: spyId },
      { type: 'playerReturned', playerId: askerId },
    ] as const) {
      expect(spy.reduce(room.game, action, ctx)).toEqual({ ok: true, slot: room.game });
    }
  });

  it('gives the rules the players without their tokens', () => {
    expect(JSON.stringify(contextOf(lobby(3), NOW))).not.toContain('token-');
  });

  describe('a spectator', () => {
    it('sees the round, but no card, no spy and no location', () => {
      const voted = castVote(playing(), 'p0', 'p1');
      if (!voted.ok) throw new Error(voted.error);
      const { spyId, location, roles } = roundOf(voted.room)!;
      const view = toRoomView(voted.room, null);
      expect(view).toMatchObject({ phase: 'playing', card: null, result: null, round: { votes: { p0: 'p1' } } });
      // The players themselves are public; nothing may say which of them is the spy.
      const text = JSON.stringify({ ...view, players: [] });
      expect(text).not.toMatch(/spyId|spyName|isSpy|role/);
      expect(text).not.toContain(`"${String(location)}"`);
      for (const role of Object.values(roles)) expect(text).not.toContain(`"${String(role)}"`);
      // The same whoever the spy is: the view doesn't depend on it.
      const other = ['p0', 'p1', 'p2', 'p3'].find((id) => id !== spyId)!;
      const { game } = voted.room;
      const swapped = { ...game, state: { phase: 'playing' as const, round: { ...roundOf(voted.room)!, spyId: other } } };
      expect(toRoomView({ ...voted.room, game: swapped }, null)).toEqual(view);
    });

    it('sees the results like everybody, and is never the owner of a company', () => {
      const ended = endRound(playing(), 'p0');
      if (!ended.ok) throw new Error(ended.error);
      const room = { ...ended.room, company: { name: 'Friday', ownerTokenHash: 'hash' }, ownerId: null };
      const view = toRoomView(room, null);
      expect(view.result).toEqual(toRoomView(room, 'p1').result);
      expect(view.company).toEqual({ name: 'Friday', isOwner: false });
    });
  });
});
