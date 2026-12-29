// The majority accused the spy: one try to name the secret is left (SPEC-spy-turns 1).
import { describe, expect, it } from 'vitest';
import { LAST_CHANCE_MS, type SpyDifficulty, type SpyMode } from '@party/shared';
import { createRoom } from '../../core/rooms.js';
import { canonical } from '../../localText.js';
import { player, testCatalog } from './catalog.fixture.js';
import {
  answerQuestion,
  askQuestion,
  castVote,
  chooseTarget,
  confirmAsked,
  deadlineOf,
  dropTarget,
  endRound,
  guessSecret,
  join,
  leave,
  phaseOf,
  resultOf,
  roundOf,
  startRound,
  timeOut,
  toRoomView,
  withRound,
} from './room.fixture.js';
import { defaultSettings } from './settings.js';
import { newSpySlot, type SpyRoom } from './state.js';

const NOW = 1_800_000_000_000;

function ok(result: { ok: true; room: SpyRoom } | { ok: false; error: string }): SpyRoom {
  if (!result.ok) throw new Error(result.error);
  return result.room;
}

interface Kind {
  mode?: SpyMode;
  difficulty?: SpyDifficulty;
  online?: boolean;
}

/** p0 (host), p1 (the spy), p2, p3; p0 is asking p2 when the last vote comes. */
function voted({ mode = 'locations', difficulty = 'normal', online = false }: Kind = {}): SpyRoom {
  const settings = { ...defaultSettings(testCatalog), mode, difficulty, online };
  let room: SpyRoom = createRoom('ABCD', player('p0', 'P0'), newSpySlot(settings));
  for (const id of ['p1', 'p2', 'p3']) room = ok(join(room, player(id, id.toUpperCase())));
  room = ok(startRound(room, 'p0', testCatalog, NOW, () => 0.3));
  room = withRound(room, { ...roundOf(room)!, spyId: 'p1', roles: { p0: 'R1', p2: 'R2', p3: 'R3' }, askerId: 'p0', firstAskerId: 'p0' });
  room = ok(online ? askQuestion(room, 'p0', 'p2', 'Где?', NOW) : chooseTarget(room, 'p0', 'p2'));
  for (const id of ['p0', 'p2']) room = ok(castVote(room, id, 'p1', NOW));
  return room;
}
const caught = (kind?: Kind): SpyRoom => ok(castVote(voted(kind), 'p3', 'p1', NOW + 1000));

const wrongOf = (room: SpyRoom) => {
  const { choices, location } = roundOf(room)!;
  return canonical(choices.find((choice) => canonical(choice) !== canonical(location))!);
};

describe('the last chance of the spy', () => {
  it('starts with the majority, for everybody at once, and says who the spy is only then', () => {
    expect(toRoomView(voted(), 'p0').round!.lastChance).toBeNull();
    expect(deadlineOf(voted())).toBeNull();
    const room = caught();
    expect(phaseOf(room)).toBe('playing');
    const lastChance = { endsAt: NOW + 1000 + LAST_CHANCE_MS, spyId: 'p1', spyName: 'P1' };
    for (const viewer of ['p0', 'p1', 'p2', null]) expect(toRoomView(room, viewer).round!.lastChance).toEqual(lastChance);
    expect(deadlineOf(room)).toBe(lastChance.endsAt);
  });

  it.each([
    { mode: 'locations', difficulty: 'normal' },
    { mode: 'words', difficulty: 'normal' }, // typed
    { mode: 'locations', difficulty: 'hard', online: true },
  ] as const)('right: the spy wins; wrong: the civilians do (%o)', (kind) => {
    const room = caught(kind);
    const secret = canonical(roundOf(room)!.location);
    expect(resultOf(ok(guessSecret(room, 'p1', secret)))).toMatchObject({
      winner: 'spy',
      outcome: { kind: 'spy-guessed', guess: secret, lastChance: true },
    });
    const wrong = wrongOf(room);
    expect(resultOf(ok(guessSecret(room, 'p1', wrong)))).toMatchObject({
      winner: 'civilians',
      outcome: { kind: 'spy-caught', guess: wrong },
    });
  });

  it('no answer: the time is over, the host ends the round or the spy leaves', () => {
    const room = caught();
    const silent = { winner: 'civilians', spyId: 'p1', spyName: 'P1', outcome: { kind: 'spy-caught', guess: null } };
    for (const after of [timeOut(room), ok(endRound(room, 'p0')), leave(room, 'p1')!]) {
      expect(phaseOf(after)).toBe('results');
      expect(resultOf(after)).toMatchObject(silent);
      expect(deadlineOf(after)).toBeNull();
      // Everybody is there with their votes, whoever has left.
      expect(resultOf(after)!.votes).toEqual([
        { voterId: 'p0', voterName: 'P0', suspectName: 'P1' },
        { voterId: 'p1', voterName: 'P1', suspectName: null },
        { voterId: 'p2', voterName: 'P2', suspectName: 'P1' },
        { voterId: 'p3', voterName: 'P3', suspectName: 'P1' },
      ]);
    }
    expect(endRound(room, 'p2')).toEqual({ ok: false, error: 'NOT_HOST' });
  });

  it('goes on when civilians leave, even with fewer than three players', () => {
    let room = caught();
    const { lastChance } = roundOf(room)!;
    for (const id of ['p0', 'p2', 'p3']) {
      room = leave(room, id)!;
      expect(roundOf(room)?.lastChance).toEqual(lastChance);
    }
    const result = resultOf(ok(guessSecret(room, 'p1', wrongOf(room))))!;
    expect(result.winner).toBe('civilians');
    expect(result.votes.map((vote) => vote.suspectName)).toEqual(['P1', null, 'P1', 'P1']);
  });

  it('refuses votes, turns and messages, and an answer from anybody but the spy', () => {
    const refused = { ok: false, error: 'LAST_CHANCE' };
    const live = caught();
    for (const id of ['p0', 'p1', 'p2']) {
      expect(castVote(live, id, 'p3')).toEqual(refused);
      expect(castVote(live, id, null)).toEqual(refused);
    }
    expect(chooseTarget(live, 'p0', 'p2')).toEqual(refused);
    expect(confirmAsked(live, 'p0')).toEqual(refused);
    expect(dropTarget(live, 'p0')).toEqual(refused);
    const online = caught({ online: true });
    expect(askQuestion(online, 'p0', 'p2', 'Где?', NOW + 9000)).toEqual(refused);
    expect(answerQuestion(online, 'p2', 'Тут', NOW + 9000)).toEqual(refused);
    expect(guessSecret(live, 'p2', roundOf(live)!.location)).toEqual({ ok: false, error: 'NOT_SPY' });
    // Something that isn't an answer doesn't use up the only try.
    expect(guessSecret(live, 'p1', 'нет в списке')).toEqual({ ok: false, error: 'INVALID_GUESS' });
  });

  it('a civilian voted out still ends the round at once', () => {
    let room = voted();
    for (const id of ['p0', 'p1', 'p2']) room = ok(castVote(room, id, 'p3', NOW));
    expect(resultOf(room)).toMatchObject({ winner: 'spy', outcome: { kind: 'wrong-accusation', accusedId: 'p3' } });
  });

  it('the spy gets no answer with it: nothing in the view tells the secret', () => {
    const room = caught({ mode: 'words', difficulty: 'hard' });
    const secret = canonical(roundOf(room)!.location);
    expect(JSON.stringify(toRoomView(room, 'p0'))).toContain(secret);
    for (const viewer of ['p1', null]) expect(JSON.stringify(toRoomView(room, viewer))).not.toContain(secret);
  });
});
