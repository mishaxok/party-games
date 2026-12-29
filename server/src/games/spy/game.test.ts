import { describe, expect, it } from 'vitest';
import {
  MAX_FEED_ENTRIES,
  MAX_MESSAGE_LENGTH,
  MAX_PLAYERS,
  MESSAGE_INTERVAL_MS,
  type SpyDifficulty,
  type SpyMode,
} from '@party/shared';
import { createRoom } from '../../core/rooms.js';
import { canonical } from '../../localText.js';
import { player, testCatalog } from './catalog.fixture.js';
import { dealRoles, shuffle } from './game.js';
import {
  addCustomSet,
  answerQuestion,
  askQuestion,
  backToLobby,
  cardFor,
  castVote,
  chooseTarget,
  confirmAsked,
  dropTarget,
  endRound,
  guessSecret,
  inRound,
  join,
  leave,
  passTurn,
  phaseOf,
  resolveVotes,
  resultOf,
  roundOf,
  startRound,
  timeOut,
  toRoomView,
  updateSettings,
  withRound,
} from './room.fixture.js';
import { newSpySlot, type SpyRoom } from './state.js';
import { defaultSettings } from './settings.js';

function lobbyWith(count: number, settings = defaultSettings(testCatalog)): SpyRoom {
  let room = createRoom('ABCD', player('p0', 'P0'), newSpySlot(settings));
  for (let i = 1; i < count; i++) {
    const result = join(room, player(`p${i}`, `P${i}`));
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
    const { players, game } = result.room;
    const round = roundOf(result.room);

    expect(game.memory.roundNumber).toBe(1);
    expect(players.map((p) => p.id)).toContain(round!.spyId);
    expect(Object.keys(round!.roles).sort()).toEqual(
      players.map((p) => p.id).filter((id) => id !== round!.spyId).sort(),
    );
  });

  it('picks the location and roles only from the chosen sets', () => {
    const room = lobbyWith(4, { mode: 'locations', difficulty: 'normal', online: false, roundMinutes: 8, locationSetIds: ['beta'], wordSetIds: ['fruit'] });
    for (let seed = 1; seed <= 20; seed++) {
      const result = startRound(room, 'p0', testCatalog, NOW, seeded(seed));
      if (!result.ok) throw new Error(result.error);
      expect(roundOf(result.room)?.location).toBe('B1');
      expect(roundOf(result.room)?.choices).toEqual(['B1']);
    }
  });

  it('gives the spy every location of the chosen sets, sorted', () => {
    const room = lobbyWith(3, { mode: 'locations', difficulty: 'normal', online: false, roundMinutes: 8, locationSetIds: ['alpha', 'gamma'], wordSetIds: ['fruit'] });
    const result = startRound(room, 'p0', testCatalog, NOW, seeded());
    expect(result.ok && roundOf(result.room)?.choices).toEqual(['A1', 'A2', 'G1']);
  });

  it('sometimes makes the host the spy too', () => {
    const spies = new Set<string>();
    for (let seed = 1; seed <= 50; seed++) {
      const result = startRound(lobbyWith(3), 'p0', testCatalog, NOW, seeded(seed));
      if (result.ok) spies.add(roundOf(result.room)!.spyId);
    }
    expect(spies).toEqual(new Set(['p0', 'p1', 'p2']));
  });
});

describe('round timer and first asker', () => {
  it.each([6, 8, 10] as const)('ends %i minutes after the start', (minutes) => {
    const room = lobbyWith(3, { mode: 'locations', difficulty: 'normal', online: false, roundMinutes: minutes, locationSetIds: ['alpha'], wordSetIds: ['fruit'] });
    const result = startRound(room, 'p0', testCatalog, NOW, seeded());
    if (!result.ok) throw new Error(result.error);
    expect(roundOf(result.room)).toMatchObject({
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
      const { firstAskerId, spyId } = roundOf(result.room)!;
      askers.add(firstAskerId);
      if (firstAskerId === spyId) spyAskedFirst = true;
    }
    expect(askers).toEqual(new Set(['p0', 'p1', 'p2']));
    expect(spyAskedFirst).toBe(true);
  });
});

/** 4 players p0..p3 (p0 = host) mid-round; p1 is the spy, the location is A1. */
function playing(count = 4): SpyRoom {
  const room = lobbyWith(count, { mode: 'locations', difficulty: 'normal', online: false, roundMinutes: 8, locationSetIds: ['alpha'], wordSetIds: ['fruit'] });
  return inRound(room, {
    startedAt: NOW,
    names: Object.fromEntries(room.players.map((p) => [p.id, p.name])),
    packs: [{ id: 'alpha', title: 'Альфа' }],
    endsAt: NOW + 480_000,
    durationMs: 480_000,
    firstAskerId: 'p0',
    askerId: 'p0',
    askedById: null,
    askingId: null,
    turns: [],
    online: false,
    feed: [],
    waitingForId: null,
    lastMessageAt: {},
    mode: 'locations',
    difficulty: 'normal',
    location: 'A1',
    category: '',
    spyId: 'p1',
    roles: Object.fromEntries(room.players.filter((p) => p.id !== 'p1').map((p) => [p.id, 'R1'])),
    choices: ['A1', 'A2'],
    votes: {},
    lastChance: null,
  });
}

function vote(room: SpyRoom, voterId: string, suspectId: string | null): SpyRoom {
  const result = castVote(room, voterId, suspectId);
  if (!result.ok) throw new Error(result.error);
  return result.room;
}

describe('castVote', () => {
  it('records, changes and withdraws a vote', () => {
    let room = vote(playing(), 'p0', 'p2');
    expect(roundOf(room)?.votes).toEqual({ p0: 'p2' });
    room = vote(room, 'p0', 'p3');
    expect(roundOf(room)?.votes).toEqual({ p0: 'p3' });
    room = vote(room, 'p0', null);
    expect(roundOf(room)?.votes).toEqual({});
  });

  it.each([
    ['yourself', 'p0'],
    ['someone not in the room', 'stranger'],
    ['not a string', 42],
  ])('refuses a vote for %s', (_, suspect) => {
    expect(castVote(playing(), 'p0', suspect)).toEqual({ ok: false, error: 'INVALID_VOTE' });
  });

  it('needs a round', () => {
    expect(castVote(lobbyWith(4), 'p0', 'p1')).toEqual({ ok: false, error: 'NO_GAME' });
  });

  it('keeps playing until someone has more than half of the votes', () => {
    // 4 players: 3 votes needed. Two votes are not enough.
    const room = vote(vote(playing(), 'p0', 'p1'), 'p2', 'p1');
    expect(phaseOf(room)).toBe('playing');
  });

  it('civilians win when the majority accuses the spy, who then says nothing', () => {
    const caught = vote(vote(vote(playing(), 'p0', 'p1'), 'p2', 'p1'), 'p3', 'p1');
    expect(phaseOf(caught)).toBe('playing'); // the last chance: lastChance.test.ts
    const room = timeOut(caught);
    expect(phaseOf(room)).toBe('results');
    expect(resultOf(room)).toMatchObject({ winner: 'civilians', outcome: { kind: 'spy-caught' }, spyName: 'P1' });
  });

  it('the spy wins when the majority accuses a civilian', () => {
    // The spy may vote too, and does: against p2.
    const room = vote(vote(vote(playing(), 'p1', 'p2'), 'p0', 'p2'), 'p3', 'p2');
    expect(resultOf(room)).toMatchObject({
      winner: 'spy',
      outcome: { kind: 'wrong-accusation', accusedId: 'p2', accusedName: 'P2' },
    });
  });

  it('a majority of 3 players is 2 votes', () => {
    const room = timeOut(vote(vote(playing(3), 'p0', 'p1'), 'p2', 'p1'));
    expect(resultOf(room)?.winner).toBe('civilians');
  });

  it('shows who voted for whom in the results, including non-voters', () => {
    const room = timeOut(vote(vote(vote(playing(), 'p0', 'p1'), 'p2', 'p1'), 'p3', 'p1'));
    expect(resultOf(room)?.votes).toEqual([
      { voterId: 'p0', voterName: 'P0', suspectName: 'P1' },
      { voterId: 'p1', voterName: 'P1', suspectName: null },
      { voterId: 'p2', voterName: 'P2', suspectName: 'P1' },
      { voterId: 'p3', voterName: 'P3', suspectName: 'P1' },
    ]);
  });
});

describe('resolveVotes after a player leaves', () => {
  it('decides the round when fewer votes are now needed', () => {
    // 5 players need 3 votes; 2 against the spy. p4 leaves -> 4 players... still 3.
    // p3 and p4 leave -> 3 players need 2: the 2 votes now decide.
    let room = vote(vote(playing(5), 'p0', 'p1'), 'p2', 'p1');
    room = leave(room, 'p4')!;
    expect(phaseOf(resolveVotes(room))).toBe('playing');
    room = leave(room, 'p3')!;
    expect(roundOf(resolveVotes(room))?.lastChance).not.toBeNull();
  });
});

describe('guessSecret', () => {
  it('the spy wins by naming the location', () => {
    const result = guessSecret(playing(), 'p1', 'A1');
    expect(result.ok && resultOf(result.room)).toMatchObject({
      winner: 'spy',
      outcome: { kind: 'spy-guessed', guess: 'A1' },
      location: 'A1',
    });
  });

  it('civilians win when the spy names a wrong location', () => {
    const result = guessSecret(playing(), 'p1', 'A2');
    expect(result.ok && resultOf(result.room)).toMatchObject({
      winner: 'civilians',
      outcome: { kind: 'spy-missed', guess: 'A2' },
    });
  });

  it('is for the spy only', () => {
    expect(guessSecret(playing(), 'p0', 'A1')).toEqual({ ok: false, error: 'NOT_SPY' });
  });

  it('accepts only locations from the spy list', () => {
    expect(guessSecret(playing(), 'p1', 'Луна')).toEqual({ ok: false, error: 'INVALID_GUESS' });
    expect(guessSecret(playing(), 'p1', 7)).toEqual({ ok: false, error: 'INVALID_GUESS' });
  });
});

describe('endRound', () => {
  it('without a majority the spy got away and wins', () => {
    const result = endRound(vote(playing(), 'p0', 'p2'), 'p0');
    expect(result.ok && resultOf(result.room)).toMatchObject({
      winner: 'spy',
      outcome: { kind: 'no-decision' },
      roundNumber: 1,
    });
    expect(result.ok && phaseOf(result.room)).toBe('results');
  });

  it('is for the host only', () => {
    expect(endRound(playing(), 'p1')).toEqual({ ok: false, error: 'NOT_HOST' });
  });

  it('needs a round to end', () => {
    expect(endRound(lobbyWith(3), 'p0')).toEqual({ ok: false, error: 'NO_GAME' });
  });
});

describe('after the results', () => {
  const results = () => {
    const result = endRound(playing(), 'p0');
    if (!result.ok) throw new Error(result.error);
    return result.room;
  };

  it('lets new players join', () => {
    expect(join(results(), player('new', 'New')).ok).toBe(true);
  });

  it('"one more round" starts a new round right from the results', () => {
    const result = startRound(results(), 'p0', testCatalog, NOW, seeded());
    expect(result.ok && phaseOf(result.room)).toBe('playing');
    expect(result.ok && resultOf(result.room)).toBeNull();
    expect(result.ok && result.room.game.memory.roundNumber).toBe(2);
  });

  it('the host can go back to the lobby', () => {
    const result = backToLobby(results(), 'p0');
    expect(result.ok && phaseOf(result.room)).toBe('lobby');
  });

  it('only the host goes back to the lobby, and only from the results', () => {
    expect(backToLobby(results(), 'p2')).toEqual({ ok: false, error: 'NOT_HOST' });
    expect(backToLobby(playing(), 'p0')).toEqual({ ok: false, error: 'NO_RESULTS' });
  });
});

describe("startRound with a host's own pack", () => {
  function withOwnPack(roles: string[], only = true): SpyRoom {
    const added = addCustomSet(lobbyWith(5), 'p0', {
      type: 'locations',
      set: {
        id: 'mine',
        name: 'Мой пак',
        locations: [
          { name: 'Чердак', roles, category: 'Мой пак' },
          { name: 'A1', roles, category: 'Мой пак' }, // the same name as a built-in location
        ],
      },
    });
    if (!added.ok) throw new Error(added.error);
    if (!only) return added.room;
    const chosen = updateSettings(added.room, 'p0', { locationSetIds: ['mine'] }, testCatalog);
    if (!chosen.ok) throw new Error(chosen.error);
    return chosen.room;
  }

  it('deals a location from the chosen own pack, repeating its roles if needed', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const result = startRound(withOwnPack(['Призрак', 'Кот']), 'p0', testCatalog, NOW, seeded(seed));
      if (!result.ok) throw new Error(result.error);
      const round = roundOf(result.room)!;
      expect(['Чердак', 'A1']).toContain(round.location);
      // 4 civilians, 2 roles: each role twice.
      expect(Object.values(round.roles).sort()).toEqual(['Кот', 'Кот', 'Призрак', 'Призрак']);
      expect(round.choices).toEqual(['Чердак', 'A1']);
    }
  });

  it("lists a name shared with a built-in location once in the spy's list", () => {
    const result = startRound(withOwnPack(['Призрак'], false), 'p0', testCatalog, NOW, seeded());
    if (!result.ok) throw new Error(result.error);
    const card = toRoomView(result.room, roundOf(result.room)!.spyId).card!;
    const names = (card.isSpy && card.choices) || [];
    expect(names.filter((n) => n === 'A1')).toHaveLength(1);
    expect(names).toEqual(['Чердак', 'A1', 'A2', 'B1', 'G1']);
  });
});

describe('words mode', () => {
  const words = (wordSetIds = ['fruit', 'tools']) =>
    lobbyWith(4, { ...defaultSettings(testCatalog), mode: 'words', wordSetIds });

  it('gives every civilian the same word and the spy only its category', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const result = startRound(words(), 'p0', testCatalog, NOW, seeded(seed));
      if (!result.ok) throw new Error(result.error);
      const round = roundOf(result.room)!;
      const word = testCatalog.wordSets.flatMap((set) => set.words).find((w) => w.text === round.location)!;
      expect(round).toMatchObject({
        mode: 'words',
        category: word.category,
        roles: {},
        choices: ['Яблоко', 'Ёлочная груша', 'Слива', 'Молоток'],
      });
    }
  });

  it('picks the word only from the chosen word sets, whatever the location sets are', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const result = startRound(words(['tools']), 'p0', testCatalog, NOW, seeded(seed));
      expect(result.ok && roundOf(result.room)?.location).toBe('Молоток');
    }
  });

  /** p1 is the spy; the word is "Ёлочная груша". */
  function playingWords(): SpyRoom {
    return inRound(words(), {
      startedAt: NOW,
      names: {},
      packs: [{ id: 'fruit', title: 'Фрукты' }],
      endsAt: NOW + 480_000,
      durationMs: 480_000,
      firstAskerId: 'p0',
      askerId: 'p0',
      askedById: null,
      askingId: null,
      turns: [],
      online: false,
      feed: [],
      waitingForId: null,
      lastMessageAt: {},
      mode: 'words',
      difficulty: 'normal',
      location: 'Ёлочная груша',
      category: 'Фрукты',
      spyId: 'p1',
      roles: {},
      choices: ['Слива', 'Яблоко', 'Ёлочная груша'],
      votes: {},
      lastChance: null,
    });
  }

  it('takes a typed guess regardless of case, extra spaces and ё/е', () => {
    const result = guessSecret(playingWords(), 'p1', '  елочная   ГРУША ');
    if (!result.ok) throw new Error(result.error);
    expect(resultOf(result.room)).toMatchObject({
      winner: 'spy',
      mode: 'words',
      location: 'Ёлочная груша',
      outcome: { kind: 'spy-guessed', guess: 'елочная ГРУША' },
    });
  });

  it('lets civilians win when the spy types another word', () => {
    const result = guessSecret(playingWords(), 'p1', 'Груша');
    expect(result.ok && resultOf(result.room)?.winner).toBe('civilians');
    expect(result.ok && resultOf(result.room)?.outcome).toEqual({ kind: 'spy-missed', guess: 'Груша' });
  });

  it('refuses an empty or too long guess without ending the round', () => {
    for (const guess of ['', '   ', 'я'.repeat(61), 42, null]) {
      expect(guessSecret(playingWords(), 'p1', guess)).toEqual({ ok: false, error: 'INVALID_GUESS' });
    }
    expect(guessSecret(playingWords(), 'p0', 'Яблоко')).toEqual({ ok: false, error: 'NOT_SPY' });
  });
});

describe('difficulty: the spy card and the guess, for all 6 combinations', () => {
  const combos = [
    ['locations', 'easy', { category: true, list: true }],
    ['locations', 'normal', { category: false, list: true }],
    ['locations', 'hard', { category: false, list: false }],
    ['words', 'easy', { category: true, list: true }],
    ['words', 'normal', { category: true, list: false }],
    ['words', 'hard', { category: false, list: false }],
  ] as const;

  function started(mode: SpyMode, difficulty: SpyDifficulty): SpyRoom {
    const settings = { ...defaultSettings(testCatalog), mode, difficulty, locationSetIds: ['alpha'], wordSetIds: ['fruit'] };
    const result = startRound(lobbyWith(4, settings), 'p0', testCatalog, NOW, seeded(3));
    if (!result.ok) throw new Error(result.error);
    return result.room;
  }

  it.each(combos)('%s on %s', (mode, difficulty, hint) => {
    const room = started(mode, difficulty);
    const round = roundOf(room)!;
    const card = cardFor(room, round.spyId);
    if (!card?.isSpy) throw new Error('the spy should get a spy card');

    // What the card shows.
    expect(card.category).toBe(hint.category ? round.category : null);
    // Alphabetical; ё sorts with е.
    const sorted = round.choices.map(canonical).sort((a, b) => a.localeCompare(b, 'ru'));
    expect(card.choices).toEqual(hint.list ? sorted : null);
    // Without a list the card says nothing about the answer.
    if (!hint.list) expect(JSON.stringify(card)).not.toContain(round.location);

    // How the spy guesses: from the list, or typed (any case, ё/е, spaces).
    const typed = ` ${canonical(round.location).toUpperCase().replace(/Ё/g, 'Е')} `;
    if (hint.list) {
      expect(guessSecret(room, round.spyId, typed)).toEqual({ ok: false, error: 'INVALID_GUESS' });
      const result = guessSecret(room, round.spyId, round.location);
      expect(result.ok && resultOf(result.room)?.winner).toBe('spy');
    } else {
      const result = guessSecret(room, round.spyId, typed);
      expect(result.ok && resultOf(result.room)?.winner).toBe('spy');
      expect(result.ok && resultOf(result.room)?.outcome.kind).toBe('spy-guessed');
    }
  });

  it('gives the category of the location itself on easy: its "## category", else the pack title', () => {
    const settings = { ...defaultSettings(testCatalog), difficulty: 'easy' as const, locationSetIds: ['alpha'] };
    // "Random" 0 picks the first location (A1, no category: the pack's title), 0.99 the last (A2).
    for (const [random, location, category] of [
      [0, 'A1', 'Альфа'],
      [0.99, 'A2', 'Двойка'],
    ] as const) {
      const result = startRound(lobbyWith(3, settings), 'p0', testCatalog, NOW, () => random);
      if (!result.ok) throw new Error(result.error);
      expect(roundOf(result.room)).toMatchObject({ location, category });
    }
  });

  it('refuses an unknown difficulty', () => {
    expect(updateSettings(lobbyWith(3), 'p0', { difficulty: 'nightmare' }, testCatalog)).toEqual({
      ok: false,
      error: 'INVALID_SETTINGS',
    });
    const hard = updateSettings(lobbyWith(3), 'p0', { difficulty: 'hard' }, testCatalog);
    expect(hard.ok && hard.room.game.settings.difficulty).toBe('hard');
  });
});

describe('passTurn ("Чей ход")', () => {
  // playing(): 4 players p0..p3, p0 asks first, p1 is the spy.
  it('starts with the first asker and nobody to avoid', () => {
    expect(roundOf(playing())).toMatchObject({ askerId: 'p0', askedById: null, turns: [] });
  });

  it('passes the turn to whoever was asked and writes the turn down', () => {
    const first = passTurn(playing(), 'p0', 'p2', NOW + 1000);
    if (!first.ok) throw new Error(first.error);
    expect(roundOf(first.room)).toMatchObject({
      askerId: 'p2',
      askedById: 'p0',
      turns: [{ askerId: 'p0', targetId: 'p2', at: NOW + 1000 }],
    });

    const second = passTurn(first.room, 'p2', 'p1', NOW + 5000);
    if (!second.ok) throw new Error(second.error);
    expect(roundOf(second.room)?.turns).toEqual([
      { askerId: 'p0', targetId: 'p2', at: NOW + 1000 },
      { askerId: 'p2', targetId: 'p1', at: NOW + 5000 },
    ]);
    expect(roundOf(second.room)).toMatchObject({ askerId: 'p1', askedById: 'p2' });
  });

  it('does not let you ask right back whoever just asked you, but later you may', () => {
    const asked = passTurn(playing(), 'p0', 'p2', NOW);
    if (!asked.ok) throw new Error(asked.error);
    expect(passTurn(asked.room, 'p2', 'p0', NOW)).toEqual({ ok: false, error: 'INVALID_TARGET' });

    const third = passTurn(asked.room, 'p2', 'p3', NOW);
    if (!third.ok) throw new Error(third.error);
    expect(passTurn(third.room, 'p3', 'p0', NOW).ok).toBe(true); // p0 didn't ask p3
  });

  it('lets only the asker pass the turn, to another player of the room', () => {
    expect(passTurn(playing(), 'p2', 'p3', NOW)).toEqual({ ok: false, error: 'NOT_YOUR_TURN' });
    for (const target of ['p0', 'nobody', 42, null]) {
      expect(passTurn(playing(), 'p0', target, NOW)).toEqual({ ok: false, error: 'INVALID_TARGET' });
    }
    expect(passTurn(lobbyWith(3), 'p0', 'p1', NOW)).toEqual({ ok: false, error: 'NO_GAME' });
  });

  it('does not change the original room', () => {
    const room = playing();
    passTurn(room, 'p0', 'p2', NOW);
    expect(roundOf(room)).toMatchObject({ askerId: 'p0', turns: [] });
  });
});

describe('a turn in two steps', () => {
  // playing(): p0 asks first, p1 is the spy.
  const done = (result: ReturnType<typeof chooseTarget>): SpyRoom => {
    if (!result.ok) throw new Error(result.error);
    return result.room;
  };

  it('choose, take it back, choose another, confirm: only the last one is written down', () => {
    let room = done(chooseTarget(playing(), 'p0', 'p2'));
    expect(roundOf(room)).toMatchObject({ askerId: 'p0', askingId: 'p2', turns: [] });
    for (const viewer of ['p0', 'p2', 'p3', null]) {
      expect(toRoomView(room, viewer).round).toMatchObject({ askerId: 'p0', askingId: 'p2', turnCount: 0 });
    }
    room = done(dropTarget(room, 'p0'));
    expect(roundOf(room)).toMatchObject({ askerId: 'p0', askingId: null, turns: [] });
    room = done(chooseTarget(room, 'p0', 'p3'));
    room = done(confirmAsked(room, 'p0', NOW + 7000));
    expect(roundOf(room)).toMatchObject({
      askerId: 'p3',
      askedById: 'p0',
      askingId: null,
      turns: [{ askerId: 'p0', targetId: 'p3', at: NOW + 7000 }],
    });
    expect(chooseTarget(room, 'p3', 'p0')).toEqual({ ok: false, error: 'INVALID_TARGET' });
  });

  it('nobody but the asker confirms, takes back or chooses', () => {
    const room = done(chooseTarget(playing(), 'p0', 'p2'));
    for (const other of ['p1', 'p2', 'p3']) {
      const refused = { ok: false, error: 'NOT_YOUR_TURN' };
      expect(confirmAsked(room, other)).toEqual(refused);
      expect(dropTarget(room, other)).toEqual(refused);
      expect(chooseTarget(room, other, 'p0')).toEqual(refused);
    }
  });

  it('there must be a choice, a round, and a live one', () => {
    const online = withRound(playing(), { ...roundOf(playing())!, online: true });
    for (const step of [confirmAsked, dropTarget]) {
      expect(step(playing(), 'p0')).toEqual({ ok: false, error: 'NOBODY_CHOSEN' });
      expect(step(online, 'p0')).toEqual({ ok: false, error: 'NOT_IN_THIS_MODE' });
      expect(step(lobbyWith(3), 'p0')).toEqual({ ok: false, error: 'NO_GAME' });
    }
  });

  it('voting and guessing go on while a question is being asked', () => {
    const room = done(chooseTarget(playing(), 'p0', 'p2'));
    expect(roundOf(vote(room, 'p3', 'p1'))).toMatchObject({ askingId: 'p2', votes: { p3: 'p1' } });
    expect(guessSecret(room, 'p1', roundOf(room)!.location).ok).toBe(true);
  });
});

describe('online mode: questions and answers', () => {
  // p0..p3, p0 asks first, p1 is the spy.
  const online = (): SpyRoom => withRound(playing(), { ...roundOf(playing())!, online: true });

  function asked(text = 'Где ты сейчас?'): SpyRoom {
    const result = askQuestion(online(), 'p0', 'p2', text, NOW);
    if (!result.ok) throw new Error(result.error);
    return result.room;
  }

  it('copies the setting into the round when it starts', () => {
    const settings = { ...defaultSettings(testCatalog), online: true };
    const result = startRound(lobbyWith(3, settings), 'p0', testCatalog, NOW, seeded());
    expect(result.ok && roundOf(result.room)).toMatchObject({ online: true, feed: [], waitingForId: null });
  });

  it('writes the question to the feed and waits for that player to answer', () => {
    const room = asked('  Где   ты\nсейчас? ');
    expect(roundOf(room)).toMatchObject({
      askerId: 'p0', // the turn passes only with the answer
      waitingForId: 'p2',
      feed: [{ askerId: 'p0', askerName: 'P0', targetId: 'p2', targetName: 'P2', question: 'Где ты сейчас?', answer: null }],
      turns: [],
    });
  });

  it('passes the turn with the answer and writes the turn down', () => {
    const result = answerQuestion(asked(), 'p2', 'Дома', NOW + 5000);
    if (!result.ok) throw new Error(result.error);
    expect(roundOf(result.room)).toMatchObject({
      askerId: 'p2',
      askedById: 'p0',
      waitingForId: null,
      feed: [{ question: 'Где ты сейчас?', answer: 'Дома' }],
      turns: [{ askerId: 'p0', targetId: 'p2', at: NOW + 5000 }],
    });
    // The new asker can't write straight back to p0.
    expect(askQuestion(result.room, 'p2', 'p0', 'А ты?', NOW + 9000)).toEqual({ ok: false, error: 'INVALID_TARGET' });
    expect(askQuestion(result.room, 'p2', 'p3', 'А ты?', NOW + 9000).ok).toBe(true);
  });

  it('follows the turn rules: only the asker, a player, not yourself, one question at a time', () => {
    expect(askQuestion(online(), 'p2', 'p3', 'Вопрос', NOW)).toEqual({ ok: false, error: 'NOT_YOUR_TURN' });
    for (const target of ['p0', 'nobody', 7]) {
      expect(askQuestion(online(), 'p0', target, 'Вопрос', NOW)).toEqual({ ok: false, error: 'INVALID_TARGET' });
    }
    expect(askQuestion(asked(), 'p0', 'p3', 'Ещё вопрос', NOW + 9000)).toEqual({ ok: false, error: 'AWAITING_ANSWER' });
  });

  it('takes an answer only from the player asked', () => {
    expect(answerQuestion(online(), 'p2', 'Ответ', NOW)).toEqual({ ok: false, error: 'NOT_ASKED' });
    expect(answerQuestion(asked(), 'p3', 'Ответ', NOW)).toEqual({ ok: false, error: 'NOT_ASKED' });
    expect(answerQuestion(asked(), 'p0', 'Ответ', NOW + 9000)).toEqual({ ok: false, error: 'NOT_ASKED' });
  });

  it(`refuses empty texts and texts over ${MAX_MESSAGE_LENGTH} characters`, () => {
    for (const text of ['', '   \n ', 'я'.repeat(MAX_MESSAGE_LENGTH + 1), 42, null]) {
      expect(askQuestion(online(), 'p0', 'p2', text, NOW)).toEqual({ ok: false, error: 'INVALID_TEXT' });
      expect(answerQuestion(asked(), 'p2', text, NOW)).toEqual({ ok: false, error: 'INVALID_TEXT' });
    }
    expect(askQuestion(online(), 'p0', 'p2', 'я'.repeat(MAX_MESSAGE_LENGTH), NOW).ok).toBe(true);
  });

  it(`lets one player send at most one message per ${MESSAGE_INTERVAL_MS} ms`, () => {
    const answered = answerQuestion(asked(), 'p2', 'Дома', NOW + 100); // p2 hasn't written yet: fine
    if (!answered.ok) throw new Error(answered.error);
    expect(askQuestion(answered.room, 'p2', 'p3', 'Вопрос', NOW + 1000)).toEqual({ ok: false, error: 'TOO_FAST' });
    expect(askQuestion(answered.room, 'p2', 'p3', 'Вопрос', NOW + 100 + MESSAGE_INTERVAL_MS).ok).toBe(true);
  });

  it(`stops at ${MAX_FEED_ENTRIES} questions a round`, () => {
    const room = online();
    const entry = { askerId: 'p3', askerName: 'P3', targetId: 'p0', targetName: 'P0', question: '?', answer: '!' };
    const full: SpyRoom = withRound(room, { ...roundOf(room)!, feed: Array.from({ length: MAX_FEED_ENTRIES }, () => entry) });
    expect(askQuestion(full, 'p0', 'p2', 'Вопрос', NOW)).toEqual({ ok: false, error: 'FEED_FULL' });
  });

  it('keeps the two ways apart: taps when live, texts when online', () => {
    expect(passTurn(online(), 'p0', 'p2', NOW)).toEqual({ ok: false, error: 'NOT_IN_THIS_MODE' });
    expect(askQuestion(playing(), 'p0', 'p2', 'Вопрос', NOW)).toEqual({ ok: false, error: 'NOT_IN_THIS_MODE' });
    expect(answerQuestion(playing(), 'p2', 'Ответ', NOW)).toEqual({ ok: false, error: 'NOT_IN_THIS_MODE' });
  });

  it('forgets the texts when the round ends: nothing of them in the results', () => {
    const answered = answerQuestion(asked('Секретный вопрос'), 'p2', 'Секретный ответ', NOW + 5000);
    if (!answered.ok) throw new Error(answered.error);
    const ended = endRound(answered.room, 'p0');
    if (!ended.ok) throw new Error(ended.error);
    expect(roundOf(ended.room)).toBeNull();
    const kept = JSON.stringify(ended.room);
    expect(kept).not.toContain('Секретный');
  });
});
