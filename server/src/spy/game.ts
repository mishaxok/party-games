// Pure round logic: dealing the cards, voting, the spy's guess and results.
import {
  MAX_FEED_ENTRIES,
  MAX_GUESS_LENGTH,
  MAX_MESSAGE_LENGTH,
  MESSAGE_INTERVAL_MS,
  MIN_PLAYERS,
  spyHint,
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
type Secret = Pick<Round, 'mode' | 'difficulty' | 'location' | 'category' | 'roles' | 'choices' | 'packs'>;

/** The spy's list: every name once (a player's pack may repeat a built-in one), alphabetical. */
function choicesOf(names: readonly string[]): string[] {
  return [...new Set(names)].sort((a, b) => a.localeCompare(b, 'ru'));
}

/**
 * Locations: a location from the chosen sets and a role for every civilian.
 * Words: a word from the chosen sets (civilians all get it).
 * Either way the round keeps its category and the list of the chosen sets: what the spy is
 * shown of them depends on the difficulty (spyHint).
 */
function dealSecret(room: Room, catalog: SpyCatalog, random: Random): { secret: Secret; spyId: string } {
  const sets = roomCatalog(room, catalog);
  const pickSpy = () => pick(room.players, random).id;
  const { difficulty } = room.settings;

  if (room.settings.mode === 'words') {
    const chosen = new Set(room.settings.wordSetIds);
    const chosenSets = sets.wordSets.filter((set) => chosen.has(set.id));
    const candidates = chosenSets.flatMap((set) => set.words);
    const word = pick(candidates, random);
    const secret: Secret = {
      mode: 'words',
      difficulty,
      location: word.text,
      category: word.category,
      roles: {},
      choices: choicesOf(candidates.map((w) => w.text)),
      packs: chosenSets.map((set) => ({ id: set.id, title: set.name })),
    };
    return { secret, spyId: pickSpy() };
  }

  const chosen = new Set(room.settings.locationSetIds);
  const chosenSets = sets.sets.filter((set) => chosen.has(set.id));
  const candidates = chosenSets.flatMap((set) => set.locations);
  const location = pick(candidates, random);
  const spyId = pickSpy();
  const civilianIds = room.players.map((p) => p.id).filter((id) => id !== spyId);
  const secret: Secret = {
    mode: 'locations',
    difficulty,
    location: location.name,
    category: location.category,
    roles: dealRoles(civilianIds, location.roles, random),
    choices: choicesOf(candidates.map((l) => l.name)),
    packs: chosenSets.map((set) => ({ id: set.id, title: set.name })),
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
  // Anyone may ask first, the spy included: otherwise it would be a hint.
  const firstAskerId = pick(room.players, random).id;
  const round: Round = {
    startedAt: now,
    endsAt: now + durationMs,
    durationMs,
    firstAskerId,
    askerId: firstAskerId,
    askedById: null,
    turns: [],
    online: room.settings.online,
    feed: [],
    waitingForId: null,
    lastMessageAt: {},
    ...secret,
    spyId,
    names: Object.fromEntries(room.players.map((p) => [p.id, p.name])),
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

/**
 * The asker says whom they asked; the turn passes to that player. Not to yourself, and not right
 * back to whoever just asked you (`now` = server time in ms, kept for the statistics).
 */
export function passTurn(room: Room, playerId: string, targetId: unknown, now: number): GameOutcome {
  const { round } = room;
  if (!round) return { ok: false, error: 'NO_GAME' };
  // Online, the turn passes with an answer (answerQuestion), not with a tap.
  if (round.online) return { ok: false, error: 'NOT_IN_THIS_MODE' };
  const error = turnError(room, round, playerId, targetId);
  if (error) return { ok: false, error };
  return { ok: true, room: { ...room, round: nextTurn(round, playerId, targetId as string, now) } };
}

/** Why `playerId` can't ask `targetId` now, or null if they can. */
function turnError(room: Room, round: Round, playerId: string, targetId: unknown): GameErrorCode | null {
  if (round.askerId !== playerId) return 'NOT_YOUR_TURN';
  const isPlayer = room.players.some((p) => p.id === targetId);
  if (typeof targetId !== 'string' || !isPlayer || targetId === playerId || targetId === round.askedById) {
    return 'INVALID_TARGET';
  }
  return null;
}

/** The turn passes to the player asked; the question is written down for the statistics. */
function nextTurn(round: Round, askerId: string, targetId: string, at: number): Round {
  const turns = [...round.turns, { askerId, targetId, at }];
  return { ...round, askerId: targetId, askedById: askerId, turns };
}

/**
 * A question or an answer as it will be shown: one line, spaces collapsed, no control
 * characters. null if it is empty or longer than MAX_MESSAGE_LENGTH.
 */
export function cleanMessage(text: unknown): string | null {
  if (typeof text !== 'string') return null;
  const clean = text.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return clean.length > 0 && clean.length <= MAX_MESSAGE_LENGTH ? clean : null;
}

/** The checks every online message goes through: online mode and the rate limit. */
function messageError(round: Round, playerId: string, now: number): GameErrorCode | null {
  if (!round.online) return 'NOT_IN_THIS_MODE';
  const last = round.lastMessageAt[playerId];
  if (last !== undefined && now - last < MESSAGE_INTERVAL_MS) return 'TOO_FAST';
  return null;
}

/**
 * Online mode, the asker: writes a question to a player (the same rules as passTurn). The turn
 * passes once they answer. The text lives only in the room's memory.
 */
export function askQuestion(room: Room, playerId: string, targetId: unknown, text: unknown, now: number): GameOutcome {
  const { round } = room;
  if (!round) return { ok: false, error: 'NO_GAME' };
  const error = messageError(round, playerId, now) ?? turnError(room, round, playerId, targetId);
  if (error) return { ok: false, error };
  if (round.waitingForId) return { ok: false, error: 'AWAITING_ANSWER' };
  if (round.feed.length >= MAX_FEED_ENTRIES) return { ok: false, error: 'FEED_FULL' };
  const question = cleanMessage(text);
  if (!question) return { ok: false, error: 'INVALID_TEXT' };

  const nameOf = (id: string) => room.players.find((p) => p.id === id)!.name;
  const entry = {
    askerId: playerId,
    askerName: nameOf(playerId),
    targetId: targetId as string,
    targetName: nameOf(targetId as string),
    question,
    answer: null,
  };
  return {
    ok: true,
    room: {
      ...room,
      round: {
        ...round,
        feed: [...round.feed, entry],
        waitingForId: entry.targetId,
        lastMessageAt: { ...round.lastMessageAt, [playerId]: now },
      },
    },
  };
}

/** Online mode, the player asked: answers the last question, and the turn passes to them. */
export function answerQuestion(room: Room, playerId: string, text: unknown, now: number): GameOutcome {
  const { round } = room;
  if (!round) return { ok: false, error: 'NO_GAME' };
  const error = messageError(round, playerId, now);
  if (error) return { ok: false, error };
  if (round.waitingForId !== playerId) return { ok: false, error: 'NOT_ASKED' };
  const answer = cleanMessage(text);
  if (!answer) return { ok: false, error: 'INVALID_TEXT' };

  const feed = [...round.feed];
  const last = feed.length - 1;
  feed[last] = { ...feed[last]!, answer };
  const answered: Round = {
    ...round,
    feed,
    waitingForId: null,
    lastMessageAt: { ...round.lastMessageAt, [playerId]: now },
  };
  return { ok: true, room: { ...room, round: nextTurn(answered, round.askerId, playerId, now) } };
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
 * Spy only: name the location or word. With a list on the card the guess must be one of it;
 * without one the spy types it, and it counts regardless of case, extra spaces and ё/е.
 * Right or wrong, the round ends.
 */
export function guessSecret(room: Room, playerId: string, guess: unknown): GameOutcome {
  const { round } = room;
  if (!round) return { ok: false, error: 'NO_GAME' };
  if (round.spyId !== playerId) return { ok: false, error: 'NOT_SPY' };
  if (typeof guess !== 'string') return { ok: false, error: 'INVALID_GUESS' };

  let right: boolean;
  let named = guess;
  if (spyHint(round.mode, round.difficulty).list) {
    if (!round.choices.includes(guess)) return { ok: false, error: 'INVALID_GUESS' };
    right = guess === round.location;
  } else {
    named = guess.trim().replace(/\s+/g, ' ');
    if (named.length === 0 || named.length > MAX_GUESS_LENGTH) return { ok: false, error: 'INVALID_GUESS' };
    right = textKey(named) === textKey(round.location);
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
