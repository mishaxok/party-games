import { describe, expect, it } from 'vitest';
import { MAX_PLAYERS } from '@party/shared';
import { testCatalog } from './catalog.fixture.js';
import { dealRoles, endRound, shuffle, startRound } from './game.js';
import { addPlayer, createRoom, type Room } from './rooms.js';
import { defaultSettings } from './settings.js';

function lobbyWith(count: number, settings = defaultSettings(testCatalog)): Room {
  let room = createRoom('ABCD', { id: 'p0', name: 'P0' }, settings);
  for (let i = 1; i < count; i++) {
    const result = addPlayer(room, { id: `p${i}`, name: `P${i}` });
    if (!result.ok) throw new Error(result.error);
    room = result.room;
  }
  return room;
}

const NOW = 1_800_000_000_000;

/** Deterministic "random" numbers for repeatable tests. */
function seeded(seed = 1): () => number {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

describe('shuffle', () => {
  it('keeps every item exactly once', () => {
    const items = [1, 2, 3, 4, 5, 6, 7];
    expect(shuffle(items, seeded()).sort()).toEqual(items);
  });

  it('does not change the input', () => {
    const items = [1, 2, 3];
    shuffle(items, seeded());
    expect(items).toEqual([1, 2, 3]);
  });
});

describe('dealRoles', () => {
  const roles = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7'];

  it('gives different roles while there are enough', () => {
    const dealt = dealRoles(['a', 'b', 'c', 'd', 'e', 'f', 'g'], roles, seeded());
    expect(new Set(Object.values(dealt)).size).toBe(7);
  });

  it('reuses roles only when there are more players than roles', () => {
    const ids = Array.from({ length: 9 }, (_, i) => `p${i}`);
    const dealt = dealRoles(ids, roles, seeded());
    expect(Object.keys(dealt)).toHaveLength(9);
    expect(new Set(Object.values(dealt)).size).toBe(7);
  });
});

describe('startRound', () => {
  it('needs at least 3 players', () => {
    expect(startRound(lobbyWith(2), 'p0', testCatalog, NOW)).toEqual({ ok: false, error: 'NOT_ENOUGH_PLAYERS' });
  });

  it('is for the host only', () => {
    expect(startRound(lobbyWith(3), 'p1', testCatalog, NOW)).toEqual({ ok: false, error: 'NOT_HOST' });
  });

  it('refuses to start a second round at the same time', () => {
    const started = startRound(lobbyWith(3), 'p0', testCatalog, NOW);
    if (!started.ok) throw new Error(started.error);
    expect(startRound(started.room, 'p0', testCatalog, NOW)).toEqual({ ok: false, error: 'GAME_IN_PROGRESS' });
  });

  it.each([3, 7, MAX_PLAYERS])('deals one spy and a role to everyone else (%i players)', (count) => {
    const result = startRound(lobbyWith(count), 'p0', testCatalog, NOW, seeded(count));
    if (!result.ok) throw new Error(result.error);
    const { round, players, roundNumber } = result.room;

    expect(roundNumber).toBe(1);
    expect(players.map((p) => p.id)).toContain(round!.spyId);
    expect(Object.keys(round!.roles).sort()).toEqual(
      players.map((p) => p.id).filter((id) => id !== round!.spyId).sort(),
    );
  });

  it('picks the location and roles only from the chosen sets', () => {
    const room = lobbyWith(4, { roundMinutes: 8, locationSetIds: ['beta'] });
    for (let seed = 1; seed <= 20; seed++) {
      const result = startRound(room, 'p0', testCatalog, NOW, seeded(seed));
      if (!result.ok) throw new Error(result.error);
      expect(result.room.round?.location).toBe('B1');
      expect(result.room.round?.locations).toEqual(['B1']);
    }
  });

  it('gives the spy every location of the chosen sets, sorted', () => {
    const room = lobbyWith(3, { roundMinutes: 8, locationSetIds: ['alpha', 'gamma'] });
    const result = startRound(room, 'p0', testCatalog, NOW, seeded());
    expect(result.ok && result.room.round?.locations).toEqual(['A1', 'A2', 'G1']);
  });

  it('sometimes makes the host the spy too', () => {
    const spies = new Set<string>();
    for (let seed = 1; seed <= 50; seed++) {
      const result = startRound(lobbyWith(3), 'p0', testCatalog, NOW, seeded(seed));
      if (result.ok) spies.add(result.room.round!.spyId);
    }
    expect(spies).toEqual(new Set(['p0', 'p1', 'p2']));
  });
});

describe('round timer and first asker', () => {
  it.each([6, 8, 10] as const)('ends %i minutes after the start', (minutes) => {
    const room = lobbyWith(3, { roundMinutes: minutes, locationSetIds: ['alpha'] });
    const result = startRound(room, 'p0', testCatalog, NOW, seeded());
    if (!result.ok) throw new Error(result.error);
    expect(result.room.round).toMatchObject({
      endsAt: NOW + minutes * 60_000,
      durationMs: minutes * 60_000,
    });
  });

  it('picks the first asker among the players, the spy included', () => {
    const askers = new Set<string>();
    let spyAskedFirst = false;
    for (let seed = 1; seed <= 60; seed++) {
      const result = startRound(lobbyWith(3), 'p0', testCatalog, NOW, seeded(seed));
      if (!result.ok) throw new Error(result.error);
      const { firstAskerId, spyId } = result.room.round!;
      askers.add(firstAskerId);
      if (firstAskerId === spyId) spyAskedFirst = true;
    }
    expect(askers).toEqual(new Set(['p0', 'p1', 'p2']));
    expect(spyAskedFirst).toBe(true);
  });
});

describe('endRound', () => {
  it('lets the host go back to the lobby', () => {
    const started = startRound(lobbyWith(3), 'p0', testCatalog, NOW);
    if (!started.ok) throw new Error(started.error);
    const ended = endRound(started.room, 'p0');
    expect(ended.ok && ended.room.round).toBeNull();
    expect(ended.ok && ended.room.roundNumber).toBe(1);
  });

  it('is for the host only', () => {
    const started = startRound(lobbyWith(3), 'p0', testCatalog, NOW);
    if (!started.ok) throw new Error(started.error);
    expect(endRound(started.room, 'p1')).toEqual({ ok: false, error: 'NOT_HOST' });
  });

  it('needs a round to end', () => {
    expect(endRound(lobbyWith(3), 'p0')).toEqual({ ok: false, error: 'NO_GAME' });
  });
});
