import { describe, expect, it } from 'vitest';
import { MAX_COMPANY_NAME_LENGTH, MAX_PLAYERS } from '@party/shared';
import {
  createRoom,
  findSession,
  generateRoomCode,
  isValidRoomCode,
  normalizeCompanyName,
  normalizeName,
  normalizeRoomCode,
  pinRoom,
  setConnected,
  unpinRoom,
  type Player,
} from '../../core/rooms.js';
import { inRound, join, leave, roundOf, toRoomView, withRound } from './room.fixture.js';
import { newSpySlot, type SpyRoom } from './state.js';
import { player, testCatalog } from './catalog.fixture.js';
import { defaultSettings } from './settings.js';

const settings = defaultSettings(testCatalog);

const alice = player('a', 'Alice');
const bob = player('b', 'Bob');
const carol = player('c', 'Carol');

function roomWith(...players: Player[]): SpyRoom {
  const [host, ...rest] = players;
  let room = createRoom('ABCD', host!, newSpySlot(settings));
  for (const p of rest) {
    const result = join(room, p);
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
    const room = createRoom('ABCD', alice, newSpySlot(settings));
    join(room, bob);
    expect(room.players).toHaveLength(1);
  });

  it('rejects a taken name, ignoring case', () => {
    expect(join(roomWith(alice), player('x', 'alice'))).toEqual({
      ok: false,
      error: 'NAME_TAKEN',
    });
  });

  it('rejects the player when the room is full', () => {
    const players = Array.from({ length: MAX_PLAYERS }, (_, i) => (player(`${i}`, `P${i}`)));
    expect(join(roomWith(...players), player('x', 'Extra'))).toEqual({
      ok: false,
      error: 'ROOM_FULL',
    });
  });
});

describe('removePlayer', () => {
  it('removes a regular player and keeps the host', () => {
    const room = leave(roomWith(alice, bob, carol), bob.id);
    expect(room?.players.map((p) => p.id)).toEqual(['a', 'c']);
    expect(room?.hostId).toBe('a');
  });

  it('passes the host role to the next player', () => {
    const room = leave(roomWith(alice, bob, carol), alice.id);
    expect(room?.hostId).toBe('b');
  });

  it('returns null when the last player leaves', () => {
    expect(leave(roomWith(alice), alice.id)).toBeNull();
  });
});

describe('during a round', () => {
  const round = {
    startedAt: 1_800_000_000_000,
    names: { a: 'Alice', b: 'Bob', c: 'Carol', d: 'Dave' },
    packs: [{ id: 'alpha', title: 'Альфа' }],
    endsAt: 1_800_000_480_000,
    durationMs: 480_000,
    firstAskerId: 'c',
    askerId: 'c',
    askedById: null,
    askingId: null,
    turns: [],
    online: false,
    feed: [],
    waitingForId: null,
    lastMessageAt: {},
    mode: 'locations' as const,
    difficulty: 'normal' as const,
    location: 'A1',
    category: '',
    spyId: 'b',
    roles: { a: 'R1', c: 'R2', d: 'R3' },
    choices: ['A1', 'A2'],
    votes: { a: 'c', c: 'd', d: 'c' },
    lastChance: null,
  };
  const dave = player('d', 'Dave');
  const playing = (): SpyRoom => inRound(roomWith(alice, bob, carol, dave), round);

  it('does not let new players join', () => {
    expect(join(playing(), player('x', 'Late'))).toEqual({ ok: false, error: 'GAME_IN_PROGRESS' });
  });

  it('goes on without a civilian who left', () => {
    const room = leave(playing(), 'c');
    expect(roundOf(room!)?.roles).toEqual({ a: 'R1', d: 'R3' });
  });

  it("drops the leaver's vote and the votes against them", () => {
    expect(roundOf(leave(playing(), 'c')!)?.votes).toEqual({});
    expect(roundOf(leave(playing(), 'd')!)?.votes).toEqual({ a: 'c' });
  });

  it('ends when the spy leaves', () => {
    expect(roundOf(leave(playing(), 'b')!)).toBeNull();
  });

  it('online: a question to a player who left stays unanswered, and the asker asks again', () => {
    const entry = { askerId: 'c', askerName: 'Carol', targetId: 'd', targetName: 'Dave', question: 'Где?', answer: null };
    const waiting = (): SpyRoom => withRound(playing(), { ...round, online: true, feed: [entry], waitingForId: 'd' });
    expect(roundOf(leave(waiting(), 'd')!)).toMatchObject({ askerId: 'c', waitingForId: null, feed: [entry] });
    // The asker left: the next player asks, nobody waits.
    expect(roundOf(leave(waiting(), 'c')!)).toMatchObject({ askerId: 'd', waitingForId: null });
    // Someone else left: still waiting.
    expect(roundOf(leave(waiting(), 'a')!)?.waitingForId).toBe('d');
  });

  it('passes the turn on when the asker leaves, and forgets a leaver who just asked', () => {
    // Carol asks; she leaves: the next player in join order (Dave) asks.
    expect(roundOf(leave(playing(), 'c')!)).toMatchObject({ askerId: 'd', askedById: null });
    // Dave asks (Alice asked him); he is the last in the list: the turn wraps around to Alice.
    const daveAsks = (): SpyRoom => withRound(playing(), { ...round, askerId: 'd', askedById: 'a' });
    expect(roundOf(leave(daveAsks(), 'd')!)).toMatchObject({ askerId: 'a', askedById: null });
    // Alice, who just asked Dave, leaves: Dave may ask anyone now.
    expect(roundOf(leave(daveAsks(), 'a')!)).toMatchObject({ askerId: 'd', askedById: null });
    // Someone else leaves: the turn stays.
    expect(roundOf(leave(daveAsks(), 'c')!)).toMatchObject({ askerId: 'd', askedById: 'a' });
  });

  it('live: whoever leaves while a question is being asked, nobody is asked by or about them', () => {
    // Carol is asking Dave, and Alice asked Carol before.
    const asking = (): SpyRoom => withRound(playing(), { ...round, askedById: 'a', askingId: 'd' });
    expect(roundOf(leave(asking(), 'd')!)).toMatchObject({ askerId: 'c', askedById: 'a', askingId: null, turns: [] });
    expect(roundOf(leave(asking(), 'c')!)).toMatchObject({ askerId: 'd', askedById: null, askingId: null, turns: [] });
    expect(roundOf(leave(asking(), 'a')!)).toMatchObject({ askerId: 'c', askedById: null, askingId: 'd' });
  });

  it('ends when fewer than 3 players are left', () => {
    const room = leave(leave(playing(), 'c')!, 'd');
    expect(roundOf(room!)).toBeNull();
  });

  it("shows a civilian only their own role and the location", () => {
    expect(toRoomView(playing(), 'a').card).toEqual({ isSpy: false, mode: 'locations', location: 'A1', role: 'R1' });
  });

  it('shows the spy the list of locations but not the location', () => {
    expect(toRoomView(playing(), 'b').card).toEqual({ isSpy: true, mode: 'locations', category: null, choices: ['A1', 'A2'] });
  });

  it('shares the timer and whose turn it is with everyone, but only the number of turns', () => {
    for (const viewer of ['a', 'b']) {
      expect(toRoomView(playing(), viewer).round).toEqual({
        endsAt: 1_800_000_480_000,
        durationMs: 480_000,
        firstAskerId: 'c',
        askerId: 'c',
        askedById: null,
        askingId: null,
        turnCount: 0,
        feed: [],
        waitingForId: null,
        votes: { a: 'c', c: 'd', d: 'c' },
        votesNeeded: 3,
        lastChance: null,
      });
    }
  });

  it('marks the phase and keeps the secret out of the public part', () => {
    const view = toRoomView(playing(), 'a');
    expect(view.phase).toBe('playing');
    expect(JSON.stringify({ ...view, card: null })).not.toMatch(/A1|R1|R2|R3/);
  });
});

describe('sessions', () => {
  it('finds a player only with the right token', () => {
    const room = roomWith(alice, bob);
    expect(findSession(room, 'a', 'token-a')?.name).toBe('Alice');
    expect(findSession(room, 'a', 'token-b')).toBeUndefined();
    expect(findSession(room, 'a', '')).toBeUndefined();
    expect(findSession(room, 'zzz', 'token-a')).toBeUndefined();
  });

  it('marks a player offline and back online', () => {
    const offline = setConnected(roomWith(alice, bob), 'b', false, 1000);
    expect(toRoomView(offline, 'a').players.map((p) => p.connected)).toEqual([true, false]);
    expect(toRoomView(setConnected(offline, 'b', true, 2000), 'a').players[1]?.connected).toBe(true);
  });
});

describe('toRoomView', () => {
  it('has no card and the lobby phase outside a round', () => {
    const view = toRoomView(roomWith(alice, bob), 'a');
    expect(view).toMatchObject({ phase: 'lobby', roundNumber: 0, round: null, result: null, card: null });
  });

  it('marks the host', () => {
    expect(toRoomView(roomWith(alice, bob), 'a').players).toEqual([
      { id: 'a', name: 'Alice', isHost: true, connected: true },
      { id: 'b', name: 'Bob', isHost: false, connected: true },
    ]);
  });

  it('never includes the secret tokens', () => {
    expect(JSON.stringify(toRoomView(roomWith(alice, bob), 'a'))).not.toContain('token-');
  });
});

describe('companies', () => {
  const OWNER = 'owner-token-hash';
  const pinned = (room: SpyRoom, by = room.hostId) => {
    const result = pinRoom(room, by, '  Пятничные  ', OWNER);
    if (!result.ok) throw new Error(result.error);
    return result.room;
  };

  it('cleans the name: spaces, control characters, length', () => {
    expect(normalizeCompanyName('  Пятничные \n  ребята ')).toBe('Пятничные ребята');
    expect(normalizeCompanyName(' \t ')).toBeNull();
    expect(normalizeCompanyName('я'.repeat(MAX_COMPANY_NAME_LENGTH))).not.toBeNull();
    expect(normalizeCompanyName('я'.repeat(MAX_COMPANY_NAME_LENGTH + 1))).toBeNull();
  });

  it('the host pins the room and becomes its owner; everyone sees the name, not the hash', () => {
    const room = pinned(roomWith(alice, bob));
    expect(room.company).toEqual({ name: 'Пятничные', ownerTokenHash: OWNER });
    expect(room.ownerId).toBe('a');
    const view = toRoomView(room, 'b');
    expect(view.company).toEqual({ name: 'Пятничные', isOwner: false });
    expect(toRoomView(room, 'a').company).toEqual({ name: 'Пятничные', isOwner: true });
    expect(JSON.stringify(view)).not.toContain(OWNER);
    expect(toRoomView(roomWith(alice), 'a').company).toBeNull();
  });

  it('only the host pins, only once, and only with a name', () => {
    const room = roomWith(alice, bob);
    expect(pinRoom(room, 'b', 'Пятничные', OWNER)).toEqual({ ok: false, error: 'NOT_HOST' });
    expect(pinRoom(room, 'a', '   ', OWNER)).toEqual({ ok: false, error: 'INVALID_COMPANY_NAME' });
    expect(pinRoom(pinned(room), 'a', 'Другие', OWNER)).toEqual({ ok: false, error: 'ALREADY_PINNED' });
  });

  it('the owner coming in becomes the host', () => {
    const room = createRoom('ABCD', bob, newSpySlot(settings), { name: 'Пятничные', ownerTokenHash: OWNER });
    expect(room.hostId).toBe('b'); // the first one in, while the owner is away
    expect(room.ownerId).toBeNull();
    const joined = join(room, alice, true);
    if (!joined.ok) throw new Error(joined.error);
    expect(joined.room.hostId).toBe('a');
    expect(joined.room.ownerId).toBe('a');
  });

  it('the owner opening the room is its host and owner', () => {
    const room = createRoom('ABCD', alice, newSpySlot(settings), { name: 'Пятничные', ownerTokenHash: OWNER }, true);
    expect(room.hostId).toBe('a');
    expect(room.ownerId).toBe('a');
  });

  it('when the owner leaves, the longest-staying player is the host until they come back', () => {
    const room = leave(pinned(roomWith(alice, bob, carol)), 'a')!;
    expect(room.hostId).toBe('b');
    expect(room.ownerId).toBeNull();
    const back = join(room, alice, true);
    if (!back.ok) throw new Error(back.error);
    expect(back.room.hostId).toBe('a');
  });

  it('only the owner deletes the company; the room goes on as an ordinary one', () => {
    const room = pinned(roomWith(alice, bob));
    expect(unpinRoom(room, 'b')).toEqual({ ok: false, error: 'NOT_OWNER' });
    expect(unpinRoom(roomWith(alice), 'a')).toEqual({ ok: false, error: 'NOT_PINNED' });
    // The host who is not the owner (the owner is away) can't delete it either.
    const ownerAway = createRoom('ABCD', bob, newSpySlot(settings), { name: 'Пятничные', ownerTokenHash: OWNER });
    expect(unpinRoom(ownerAway, 'b')).toEqual({ ok: false, error: 'NOT_OWNER' });

    const result = unpinRoom(room, 'a');
    if (!result.ok) throw new Error(result.error);
    expect(result.room.company).toBeNull();
    expect(result.room.ownerId).toBeNull();
    expect(result.room.players).toEqual(room.players);
    expect(result.room.hostId).toBe('a');
  });

  it('"owner" means nothing in a room that is not a company', () => {
    const joined = join(roomWith(alice), bob, true);
    if (!joined.ok) throw new Error(joined.error);
    expect(joined.room.hostId).toBe('a');
    expect(joined.room.ownerId).toBeNull();
  });
});
