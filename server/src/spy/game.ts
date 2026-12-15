// Pure round logic: dealing the cards and ending a round.
import { MIN_PLAYERS, type GameErrorCode } from '@party/shared';
import type { LocationCatalog } from './content.js';
import type { Room, Round } from './rooms.js';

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

/**
 * Host only: picks a location from the chosen sets, a spy, the roles and who
 * asks first, and sets the time the round ends (`now` = server time in ms).
 */
export function startRound(
  room: Room,
  playerId: string,
  catalog: LocationCatalog,
  now: number,
  random: Random = Math.random,
): GameOutcome {
  if (room.hostId !== playerId) return { ok: false, error: 'NOT_HOST' };
  if (room.round) return { ok: false, error: 'GAME_IN_PROGRESS' };
  if (room.players.length < MIN_PLAYERS) return { ok: false, error: 'NOT_ENOUGH_PLAYERS' };

  const chosen = new Set(room.settings.locationSetIds);
  const candidates = catalog.sets.filter((set) => chosen.has(set.id)).flatMap((set) => set.locations);
  const location = pick(candidates, random);

  const spyId = pick(room.players, random).id;
  const civilianIds = room.players.map((p) => p.id).filter((id) => id !== spyId);

  const durationMs = room.settings.roundMinutes * 60_000;
  const round: Round = {
    endsAt: now + durationMs,
    durationMs,
    // Anyone may ask first, the spy included: otherwise it would be a hint.
    firstAskerId: pick(room.players, random).id,
    location: location.name,
    spyId,
    roles: dealRoles(civilianIds, location.roles, random),
    locations: candidates.map((l) => l.name).sort((a, b) => a.localeCompare(b, 'ru')),
  };
  return { ok: true, room: { ...room, round, roundNumber: room.roundNumber + 1 } };
}

/** Host only: back to the lobby (until voting and results exist). */
export function endRound(room: Room, playerId: string): GameOutcome {
  if (room.hostId !== playerId) return { ok: false, error: 'NOT_HOST' };
  if (!room.round) return { ok: false, error: 'NO_GAME' };
  return { ok: true, room: { ...room, round: null } };
}
