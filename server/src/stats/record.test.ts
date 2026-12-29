import { describe, expect, it } from 'vitest';
import { createRoom } from '../core/rooms.js';
import { player, testCatalog } from '../games/spy/catalog.fixture.js';
import {
  castVote,
  guessSecret,
  join,
  leave,
  passTurn,
  roundOf,
  startRound,
  withRound,
} from '../games/spy/room.fixture.js';
import { newSpySlot, type SpyRoom } from '../games/spy/state.js';
import { defaultSettings } from '../games/spy/settings.js';
import { roundRecord } from './record.js';

const START = Date.UTC(2026, 11, 22, 20, 0, 0);
const COMPANY = { name: 'Пятничные', ownerTokenHash: 'hash' };

/** Миша (host), Аня, Олег, Вера in a room; the company's unless `company` is false. */
function lobby(company = true): SpyRoom {
  const settings = { ...defaultSettings(testCatalog), locationSetIds: ['alpha', 'beta'] };
  let room = createRoom('ABCD', player('m', 'Миша'), newSpySlot(settings), company ? COMPANY : null, company);
  for (const p of [player('a', 'Аня'), player('o', 'Олег'), player('v', 'Вера')]) {
    const joined = join(room, p);
    if (!joined.ok) throw new Error(joined.error);
    room = joined.room;
  }
  return room;
}

function ok(result: { ok: true; room: SpyRoom } | { ok: false; error: string }): SpyRoom {
  if (!result.ok) throw new Error(result.error);
  return result.room;
}

/** A round where Олег is the spy (the dealing random is fixed below). */
function playing(company = true): SpyRoom {
  const room = ok(startRound(lobby(company), 'm', testCatalog, START, () => 0.5));
  // Make the spy and the first asker known, whatever the random picked.
  const round = roundOf(room)!;
  const roles = { m: 'Роль 1', a: 'Роль 2', v: 'Роль 3' };
  return withRound(room, { ...round, spyId: 'o', roles, askerId: 'm', askedById: null, firstAskerId: 'm' });
}

describe('roundRecord: what a finished round of a company leaves', () => {
  it('a round ended by votes: everything SPEC 4 lists, by names', () => {
    let room = playing();
    room = ok(passTurn(room, 'm', 'a', START + 15_000));
    room = ok(passTurn(room, 'a', 'o', START + 42_000));
    room = ok(castVote(room, 'm', 'o'));
    room = ok(castVote(room, 'a', 'o'));
    const before = ok(castVote(room, 'v', 'o')); // 3 of 4: the spy is caught
    expect(roundRecord(room, before, START)).toBeNull(); // not over yet: the last chance
    const wrong = roundOf(before)!.choices.find((c) => c !== roundOf(before)!.location)!;
    const after = ok(guessSecret(before, 'o', wrong)); // not kept: the table has no place for it
    const end = START + 390_000;

    expect(roundRecord(before, after, end)).toEqual({
      companyCode: 'ABCD',
      mode: 'locations',
      difficulty: 'normal',
      online: false,
      item: roundOf(before)!.location,
      category: roundOf(before)!.category,
      spyName: 'Олег',
      startedAt: '2026-12-22T20:00:00.000Z',
      endedAt: '2026-12-22T20:06:30.000Z',
      durationMs: 390_000,
      winner: 'civilians',
      outcome: 'spy-caught',
      spyGuess: null,
      packs: [
        { id: 'alpha', title: 'Альфа' },
        { id: 'beta', title: 'Бета' },
      ],
      players: [
        { name: 'Миша', role: 'Роль 1' },
        { name: 'Аня', role: 'Роль 2' },
        { name: 'Олег', role: null },
        { name: 'Вера', role: 'Роль 3' },
      ],
      votes: [
        { voterName: 'Миша', suspectName: 'Олег' },
        { voterName: 'Аня', suspectName: 'Олег' },
        { voterName: 'Вера', suspectName: 'Олег' },
      ],
      turns: [
        { askerName: 'Миша', targetName: 'Аня', atMs: 15_000 },
        { askerName: 'Аня', targetName: 'Олег', atMs: 42_000 },
      ],
    });
  });

  it('a spy who leaves during the last chance has lost, and has played', () => {
    let room = playing();
    for (const id of ['m', 'a', 'v']) room = ok(castVote(room, id, 'o'));
    const record = roundRecord(room, leave(room, 'o')!, START + 60_000)!;
    expect(record).toMatchObject({ winner: 'civilians', outcome: 'spy-caught', spyGuess: null, spyName: 'Олег' });
    expect(record.players).toHaveLength(4);
    expect(record.players).toContainEqual({ name: 'Олег', role: null });
    expect(record.votes).toHaveLength(3);
  });

  it('a right last try is a guess like any other', () => {
    let room = playing();
    for (const id of ['m', 'a', 'v']) room = ok(castVote(room, id, 'o'));
    const { location } = roundOf(room)!;
    const record = roundRecord(room, ok(guessSecret(room, 'o', location)), START + 60_000);
    expect(record).toMatchObject({ winner: 'spy', outcome: 'spy-guessed', spyGuess: location });
  });

  it("keeps the spy's guess", () => {
    const before = playing();
    const wrong = roundOf(before)!.choices.find((c) => c !== roundOf(before)!.location)!;
    const record = roundRecord(before, ok(guessSecret(before, 'o', wrong)), START + 60_000);
    expect(record).toMatchObject({ winner: 'civilians', outcome: 'spy-missed', spyGuess: wrong });
  });

  it('a player who asked and then left still has a name in the turns', () => {
    let room = playing();
    room = ok(passTurn(room, 'm', 'v', START + 10_000));
    room = leave(room, 'v')!; // Вера leaves; 3 players are enough to go on
    const after = ok(guessSecret(room, 'o', roundOf(room)!.location));
    const record = roundRecord(room, after, START + 20_000)!;
    expect(record.turns).toEqual([{ askerName: 'Миша', targetName: 'Вера', atMs: 10_000 }]);
    expect(record.players.map((p) => p.name)).toEqual(['Миша', 'Аня', 'Олег']);
    expect(record).toMatchObject({ winner: 'spy', outcome: 'spy-guessed' });
  });

  it('nothing for an aborted round, an ordinary room, or anything but the end of a round', () => {
    const room = playing();
    // The spy leaves: the round is aborted, back to the lobby without results.
    expect(roundRecord(room, leave(room, 'o')!, START + 1000)).toBeNull();
    // An ordinary room's round ends: not a company, not recorded.
    const ordinary = playing(false);
    expect(roundRecord(ordinary, ok(guessSecret(ordinary, 'o', 'A1')), START + 1000)).toBeNull();
    // A move inside the round, or a change in the lobby: nothing ended.
    expect(roundRecord(room, ok(castVote(room, 'm', 'a')), START + 1000)).toBeNull();
    expect(roundRecord(lobby(), lobby(), START)).toBeNull();
  });
});
