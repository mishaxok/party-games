import { describe, expect, it } from 'vitest';
import { MAX_PLAYERS } from '@party/shared';
import {
  addPlayer,
  createRoom,
  generateRoomCode,
  isValidRoomCode,
  normalizeName,
  normalizeRoomCode,
  removePlayer,
  toRoomView,
  type Room,
} from './rooms.js';
import { testCatalog } from './catalog.fixture.js';
import { defaultSettings } from './settings.js';

const settings = defaultSettings(testCatalog);

const alice = { id: 'a', name: 'Alice' };
const bob = { id: 'b', name: 'Bob' };
const carol = { id: 'c', name: 'Carol' };

function roomWith(...players: { id: string; name: string }[]): Room {
  const [host, ...rest] = players;
  let room = createRoom('ABCD', host!, settings);
  for (const p of rest) {
    const result = addPlayer(room, p);
    if (!result.ok) throw new Error(result.error);
    room = result.room;
  }
  return room;
}

describe('generateRoomCode', () => {
  it('makes a valid 4-letter code', () => {
    const code = generateRoomCode(() => false);
    expect(isValidRoomCode(code)).toBe(true);
  });

  it('skips codes that are already taken', () => {
    // random() = 0 always picks "A", so the first try is AAAA, then BBBB.
    const values = [0, 0, 0, 0, 0.05, 0.05, 0.05, 0.05];
    const code = generateRoomCode((c) => c === 'AAAA', () => values.shift()!);
    expect(code).toBe('BBBB');
  });
});

describe('isValidRoomCode', () => {
  it.each(['ABCD', 'ZZZZ'])('accepts %s', (code) => expect(isValidRoomCode(code)).toBe(true));
  it.each(['', 'ABC', 'ABCDE', 'abcd', 'AB1D', 'ABOD', 'ABID'])('rejects "%s"', (code) =>
    expect(isValidRoomCode(code)).toBe(false),
  );
});

describe('normalizeRoomCode', () => {
  it('trims and uppercases', () => {
    expect(normalizeRoomCode('  abcd ')).toBe('ABCD');
    expect(normalizeRoomCode('AbCd')).toBe('ABCD');
  });
});

describe('normalizeName', () => {
  it('trims and collapses spaces', () => {
    expect(normalizeName('  Анна   Мария ')).toBe('Анна Мария');
  });
  it('rejects empty and too long names', () => {
    expect(normalizeName('   ')).toBeNull();
    expect(normalizeName('x'.repeat(21))).toBeNull();
  });
});

describe('addPlayer', () => {
  it('adds a player to the end', () => {
    const room = roomWith(alice, bob);
    expect(room.players.map((p) => p.name)).toEqual(['Alice', 'Bob']);
  });

  it('does not change the original room', () => {
    const room = createRoom('ABCD', alice, settings);
    addPlayer(room, bob);
    expect(room.players).toHaveLength(1);
  });

  it('rejects a taken name, ignoring case', () => {
    expect(addPlayer(roomWith(alice), { id: 'x', name: 'alice' })).toEqual({
      ok: false,
      error: 'NAME_TAKEN',
    });
  });

  it('rejects the player when the room is full', () => {
    const players = Array.from({ length: MAX_PLAYERS }, (_, i) => ({ id: `${i}`, name: `P${i}` }));
    expect(addPlayer(roomWith(...players), { id: 'x', name: 'Extra' })).toEqual({
      ok: false,
      error: 'ROOM_FULL',
    });
  });
});

describe('removePlayer', () => {
  it('removes a regular player and keeps the host', () => {
    const room = removePlayer(roomWith(alice, bob, carol), bob.id);
    expect(room?.players.map((p) => p.id)).toEqual(['a', 'c']);
    expect(room?.hostId).toBe('a');
  });

  it('passes the host role to the next player', () => {
    const room = removePlayer(roomWith(alice, bob, carol), alice.id);
    expect(room?.hostId).toBe('b');
  });

  it('returns null when the last player leaves', () => {
    expect(removePlayer(roomWith(alice), alice.id)).toBeNull();
  });
});

describe('toRoomView', () => {
  it('marks the host', () => {
    expect(toRoomView(roomWith(alice, bob)).players).toEqual([
      { id: 'a', name: 'Alice', isHost: true },
      { id: 'b', name: 'Bob', isHost: false },
    ]);
  });
});
