// Pure round logic: dealing the cards, voting, the spy's guess and results.
import {
  MAX_GUESS_LENGTH,
  MIN_PLAYERS,
  textKey,
  type GameErrorCode,
  type RoundOutcome,
  type RoundResult,
} from '@party/shared';
import type { SpyCatalog } from './content.js';
import { roomCatalog, votesNeeded, type Room, type Round } from './rooms.js';

export type GameOutcome = { ok: true; room: Room } | { ok: false; error: GameErrorCode };

export type Random = () => number;

/** Fisher–Yates shuffle: every order is equally likely. Returns a new array. */
export function shuffle<T>(items: readonly T[], random: Random = Math.random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

function pick<T>(items: readonly T[], random: Random): T {
  const item = items[Math.floor(random() * items.length)];
  if (item === undefined) throw new Error('pick() from an empty list');
  return item;
}

/**
 * Gives every civilian a role. Roles are all different while there are
 * enough of them; with more civilians than roles a new shuffled pass begins.
 */
export function dealRoles(
  civilianIds: readonly string[],
  roles: readonly string[],
  random: Random = Math.random,
): Record<string, string> {
  const dealt: Record<string, string> = {};
  let deck: string[] = [];
  for (const id of civilianIds) {
    if (deck.length === 0) deck = shuffle(roles, random);
    dealt[id] = deck.pop()!;
  }
  return dealt;
}

/** The secret part of a round: what civilians know and the spy has to find out. */
type Secret = Pick<Round, 'mode' | 'location' | 'category' | 'roles' | 'locations'>;

/**
 * Locations: a location from the chosen sets, a role for every civilian, the list for the spy.
 * Words: a word from the chosen sets (civilians all get it), its category for the spy.
 */
function dealSecret(room: Room, catalog: SpyCatalog, random: Random): { secret: Secret; spyId: string } {
  const sets = roomCatalog(room, catalog);
  const pickSpy = () => pick(room.players, random).id;

  if (room.settings.mode === 'words') {
    const chosen = new Set(room.settings.wordSetIds);
    const word = pick(
      sets.wordSets.filter((set) => chosen.has(set.id)).flatMap((set) => set.words),
      random,
    );
    const secret: Secret = { mode: 'words', location: word.text, category: word.category, roles: {}, locations: [] };
    return { secret, spyId: pickSpy() };
  }

  const chosen = new Set(room.settings.locationSetIds);
  const candidates = sets.sets.filter((set) => chosen.has(set.id)).flatMap((set) => set.locations);
  const location = pick(candidates, random);
  const spyId = pickSpy();
  const civilianIds = room.players.map((p) => p.id).filter((id) => id !== spyId);
  const secret: Secret = {
    mode: 'locations',
    location: location.name,
    category: '',
    roles: dealRoles(civilianIds, location.roles, random),
    // A player's pack may repeat a built-in name ("Пляж"): the spy's list shows it once.
    locations: [...new Set(candidates.map((l) => l.name))].sort((a, b) => a.localeCompare(b, 'ru')),
  };
  return { secret, spyId };
}

/**
 * Host only: picks the secret (a location with roles, or a word) from the chosen sets, a spy
 * and who asks first, and sets the time the round ends (`now` = server time in ms).
 */
export function startRound(
  room: Room,
  playerId: string,
  catalog: SpyCatalog,
  now: number,
  random: Random = Math.random,
): GameOutcome {
  if (room.hostId !== playerId) return { ok: false, error: 'NOT_HOST' };
  if (room.round) return { ok: false, error: 'GAME_IN_PROGRESS' };
  if (room.players.length < MIN_PLAYERS) return { ok: false, error: 'NOT_ENOUGH_PLAYERS' };

  const { secret, spyId } = dealSecret(room, catalog, random);
  const durationMs = room.settings.roundMinutes * 60_000;
  const round: Round = {
    endsAt: now + durationMs,
    durationMs,
    // Anyone may ask first, the spy included: otherwise it would be a hint.
    firstAskerId: pick(room.players, random).id,
    ...secret,
    spyId,
    votes: {},
  };
  return { ok: true, room: { ...room, round, result: null, roundNumber: room.roundNumber + 1 } };
}

/** Ends the round: the secret round turns into public results. */
function finishRound(room: Room, round: Round, outcome: RoundOutcome): Room {
  const nameOf = (id: string) => room.players.find((p) => p.id === id)?.name ?? '?';
  const spyWins =
    outcome.kind === 'wrong-accusation' || outcome.kind === 'spy-guessed' || outcome.kind === 'no-decision';

  const result: RoundResult = {
    roundNumber: room.roundNumber,
    winner: spyWins ? 'spy' : 'civilians',
    outcome,
    spyId: round.spyId,
    spyName: nameOf(round.spyId),
    mode: round.mode,
    location: round.location,
    votes: room.players.map((p) => {
      const suspectId = round.votes[p.id];
      return { voterId: p.id, voterName: p.name, suspectName: suspectId ? nameOf(suspectId) : null };
    }),
  };
  return { ...room, round: null, result };
}

/**
 * If one suspect has a majority, the round is over. Called after every vote
 * and after a player leaves (fewer players = fewer votes needed).
 */
export function resolveVotes(room: Room): Room {
  const { round } = room;
  if (!round) return room;

  const counts = new Map<string, number>();
  for (const suspectId of Object.values(round.votes)) {
    counts.set(suspectId, (counts.get(suspectId) ?? 0) + 1);
  }
  const needed = votesNeeded(room.players.length);
  // At most one suspect can have more than half of the votes.
  const accusedId = [...counts].find(([, count]) => count >= needed)?.[0];
  if (!accusedId) return room;

  if (accusedId === round.spyId) return finishRound(room, round, { kind: 'spy-caught' });
  const accusedName = room.players.find((p) => p.id === accusedId)?.name ?? '?';
  return finishRound(room, round, { kind: 'wrong-accusation', accusedId, accusedName });
}

/** Any player: vote that `suspectId` is the spy, or withdraw the vote with null. */
export function castVote(room: Room, voterId: string, suspectId: unknown): GameOutcome {
  const { round } = room;
  if (!round) return { ok: false, error: 'NO_GAME' };

  const votes = { ...round.votes };
  if (suspectId === null) {
    delete votes[voterId];
  } else {
    const isPlayer = room.players.some((p) => p.id === suspectId);
    if (typeof suspectId !== 'string' || !isPlayer || suspectId === voterId) {
      return { ok: false, error: 'INVALID_VOTE' };
    }
    votes[voterId] = suspectId;
  }
  return { ok: true, room: resolveVotes({ ...room, round: { ...round, votes } }) };
}

/**
 * Spy only: name the location (one from the list) or, in words mode, type the word. Right or
 * wrong, the round ends. A typed word counts regardless of case, extra spaces and ё/е.
 */
export function guessSecret(room: Room, playerId: string, guess: unknown): GameOutcome {
  const { round } = room;
  if (!round) return { ok: false, error: 'NO_GAME' };
  if (round.spyId !== playerId) return { ok: false, error: 'NOT_SPY' };
  if (typeof guess !== 'string') return { ok: false, error: 'INVALID_GUESS' };

  let right: boolean;
  let named = guess;
  if (round.mode === 'words') {
    named = guess.trim().replace(/\s+/g, ' ');
    if (named.length === 0 || named.length > MAX_GUESS_LENGTH) return { ok: false, error: 'INVALID_GUESS' };
    right = textKey(named) === textKey(round.location);
  } else {
    if (!round.locations.includes(guess)) return { ok: false, error: 'INVALID_GUESS' };
    right = guess === round.location;
  }
  const outcome: RoundOutcome = right ? { kind: 'spy-guessed', guess: named } : { kind: 'spy-missed', guess: named };
  return { ok: true, room: finishRound(room, round, outcome) };
}

/** Host only: end the round without a majority. The spy got away, so the spy wins. */
export function endRound(room: Room, playerId: string): GameOutcome {
  if (room.hostId !== playerId) return { ok: false, error: 'NOT_HOST' };
  if (!room.round) return { ok: false, error: 'NO_GAME' };
  return { ok: true, room: finishRound(room, room.round, { kind: 'no-decision' }) };
}

/** Host only: from the results back to the lobby. */
export function backToLobby(room: Room, playerId: string): GameOutcome {
  if (room.hostId !== playerId) return { ok: false, error: 'NOT_HOST' };
  if (!room.result) return { ok: false, error: 'NO_RESULTS' };
  return { ok: true, room: { ...room, result: null } };
}
