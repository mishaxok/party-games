// Pure round logic: dealing the cards, voting, the spy's guess and results.
import {
  LAST_CHANCE_MS,
  MAX_FEED_ENTRIES,
  MAX_GUESS_LENGTH,
  MAX_MESSAGE_LENGTH,
  MESSAGE_INTERVAL_MS,
  MIN_PLAYERS,
  spyHint,
  textKey,
  type GameErrorCode,
  type RoomActionErrorCode,
} from '@party/shared';
import { shuffle } from '../../random.js';
import type { GameContext, SlotResult } from '../../core/game.js';
import { allTexts, canonical, type LocalText } from '../../localText.js';
import type { SpyCatalog } from './content.js';
import { resultOf, roomCatalog, roundOf, withRound, type Round, type SpySlot, type StoredResult } from './state.js';

export type GameOutcome = SlotResult<SpySlot, GameErrorCode>;

export type Random = GameContext['random'];

/** More than half of all players. */
export function votesNeeded(playerCount: number): number {
  return Math.floor(playerCount / 2) + 1;
}

export { shuffle };

function pick<T>(items: readonly T[], random: Random): T {
  const item = items[Math.floor(random() * items.length)];
  if (item === undefined) throw new Error('pick() from an empty list');
  return item;
}

/**
 * Gives every civilian a role. Roles are all different while there are
 * enough of them; with more civilians than roles a new shuffled pass begins.
 */
export function dealRoles<Role extends LocalText>(
  civilianIds: readonly string[],
  roles: readonly Role[],
  random: Random = Math.random,
): Record<string, Role> {
  const dealt: Record<string, Role> = {};
  let deck: Role[] = [];
  for (const id of civilianIds) {
    if (deck.length === 0) deck = shuffle(roles, random);
    dealt[id] = deck.pop()!;
  }
  return dealt;
}

/** The secret part of a round: what civilians know and the spy has to find out. */
type Secret = Pick<Round, 'mode' | 'difficulty' | 'location' | 'category' | 'roles' | 'choices' | 'packs'>;

/** What the spy chooses from: every name once. A player's pack may repeat a built-in one: that one wins, it is translated. */
function choicesOf(names: readonly LocalText[]): LocalText[] {
  const byName = new Map<string, LocalText>();
  for (const name of names) if (!byName.has(canonical(name))) byName.set(canonical(name), name);
  return [...byName.values()];
}

/** The item as the spy's list has it, so that everybody's card and the list say the same. */
function asListed(name: LocalText, choices: readonly LocalText[]): LocalText {
  return choices.find((choice) => canonical(choice) === canonical(name)) ?? name;
}

/**
 * Locations: a location from the chosen sets and a role for every civilian.
 * Words: a word from the chosen sets (civilians all get it).
 * Either way the round keeps its category and the list of the chosen sets: what the spy is
 * shown of them depends on the difficulty (spyHint).
 */
function dealSecret(slot: SpySlot, { players, random }: GameContext, catalog: SpyCatalog): { secret: Secret; spyId: string } {
  const sets = roomCatalog(slot, catalog);
  const pickSpy = () => pick(players, random).id;
  const { settings } = slot;
  const { difficulty } = settings;

  if (settings.mode === 'words') {
    const chosen = new Set(settings.wordSetIds);
    const chosenSets = sets.wordSets.filter((set) => chosen.has(set.id));
    const candidates = chosenSets.flatMap((set) => set.words);
    const word = pick(candidates, random);
    const choices = choicesOf(candidates.map((w) => w.text));
    const secret: Secret = {
      mode: 'words',
      difficulty,
      location: asListed(word.text, choices),
      category: word.category,
      roles: {},
      choices,
      packs: chosenSets.map((set) => ({ id: set.id, title: canonical(set.name) })),
    };
    return { secret, spyId: pickSpy() };
  }

  const chosen = new Set(settings.locationSetIds);
  const chosenSets = sets.sets.filter((set) => chosen.has(set.id));
  const candidates = chosenSets.flatMap((set) => set.locations);
  const location = pick(candidates, random);
  const choices = choicesOf(candidates.map((l) => l.name));
  const spyId = pickSpy();
  const civilianIds = players.map((p) => p.id).filter((id) => id !== spyId);
  const secret: Secret = {
    mode: 'locations',
    difficulty,
    location: asListed(location.name, choices),
    category: location.category,
    roles: dealRoles(civilianIds, location.roles, random),
    choices,
    packs: chosenSets.map((set) => ({ id: set.id, title: canonical(set.name) })),
  };
  return { secret, spyId };
}

export function canStart(slot: SpySlot, { players }: GameContext): { ok: true } | { ok: false; error: RoomActionErrorCode } {
  if (roundOf(slot)) return { ok: false, error: 'GAME_IN_PROGRESS' };
  if (players.length < MIN_PLAYERS) return { ok: false, error: 'NOT_ENOUGH_PLAYERS' };
  return { ok: true };
}

/**
 * Picks the secret (a location with roles, or a word) from the chosen sets, a spy and who asks
 * first, and sets the time the round ends.
 */
export function startRound(slot: SpySlot, ctx: GameContext, catalog: SpyCatalog): SpySlot {
  const { players, now, random } = ctx;
  const { settings, memory } = slot;
  const { secret, spyId } = dealSecret(slot, ctx, catalog);
  const durationMs = settings.roundMinutes * 60_000;
  // Anyone may ask first, the spy included: otherwise it would be a hint.
  const firstAskerId = pick(players, random).id;
  const round: Round = {
    startedAt: now,
    endsAt: now + durationMs,
    durationMs,
    firstAskerId,
    askerId: firstAskerId,
    askedById: null,
    askingId: null,
    turns: [],
    online: settings.online,
    feed: [],
    waitingForId: null,
    lastMessageAt: {},
    ...secret,
    spyId,
    names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    votes: {},
    lastChance: null,
  };
  return withRound({ ...slot, memory: { ...memory, roundNumber: memory.roundNumber + 1 } }, round);
}

/** Ends the round: the secret round turns into public results. */
function finishRound(slot: SpySlot, { players }: GameContext, round: Round, outcome: StoredResult['outcome']): SpySlot {
  // Not from `players`: somebody may have left during the last chance.
  const nameOf = (id: string) => round.names[id] ?? '?';
  const here = new Set(players.map((p) => p.id));
  // Their votes decided the round, so they stay in the results; so does the spy.
  const inResults = Object.keys(round.names).filter((id) => here.has(id) || id in round.votes || id === round.spyId);
  const spyWins =
    outcome.kind === 'wrong-accusation' || outcome.kind === 'spy-guessed' || outcome.kind === 'no-decision';

  const result: StoredResult = {
    roundNumber: slot.memory.roundNumber,
    winner: spyWins ? 'spy' : 'civilians',
    outcome,
    spyId: round.spyId,
    spyName: nameOf(round.spyId),
    mode: round.mode,
    location: round.location,
    votes: inResults.map((id) => {
      const suspectId = round.votes[id];
      return { voterId: id, voterName: nameOf(id), suspectName: suspectId ? nameOf(suspectId) : null };
    }),
  };
  return { ...slot, state: { phase: 'results', result } };
}

/**
 * If one suspect has a majority, the vote is over: the spy gets the last chance, a wrong accusation
 * ends the round. Called after every vote
 * and after a player leaves (fewer players = fewer votes needed).
 */
export function resolveVotes(slot: SpySlot, ctx: GameContext): SpySlot {
  const round = roundOf(slot);
  if (!round) return slot;

  const counts = new Map<string, number>();
  for (const suspectId of Object.values(round.votes)) {
    counts.set(suspectId, (counts.get(suspectId) ?? 0) + 1);
  }
  const needed = votesNeeded(ctx.players.length);
  // At most one suspect can have more than half of the votes.
  const accusedId = [...counts].find(([, count]) => count >= needed)?.[0];
  if (!accusedId) return slot;

  if (accusedId === round.spyId) {
    return withRound(slot, { ...round, askingId: null, waitingForId: null, lastChance: { endsAt: ctx.now + LAST_CHANCE_MS } });
  }
  const accusedName = ctx.players.find((p) => p.id === accusedId)?.name ?? '?';
  return finishRound(slot, ctx, round, { kind: 'wrong-accusation', accusedId, accusedName });
}

/** The spy was voted out and named nothing: civilians win. */
function caughtSilent(slot: SpySlot, ctx: GameContext, round: Round): SpySlot {
  return finishRound(slot, ctx, round, { kind: 'spy-caught', guess: null });
}

/** The time given by `deadline` is over: only the last chance has one. */
export function timeOver(slot: SpySlot, ctx: GameContext): SpySlot {
  const round = roundOf(slot);
  return round?.lastChance ? caughtSilent(slot, ctx, round) : slot;
}

/**
 * The player `playerId` has just left the room (`ctx.players` is without them already). The round goes on
 * without them, unless it can't: then back to the lobby. Fewer players also means fewer votes
 * needed, so the votes may now decide the round.
 */
export function playerLeft(slot: SpySlot, ctx: GameContext, playerId: string): SpySlot {
  const round = roundOf(slot);
  if (!round) return slot;
  // After the vote everything depends on the spy alone, and leaving doesn't undo the defeat.
  if (round.lastChance) return round.spyId === playerId ? caughtSilent(slot, ctx, round) : slot;
  if (round.spyId === playerId || ctx.players.length < MIN_PLAYERS) return { ...slot, state: null };
  return resolveVotes(withRound(slot, roundWithout(ctx, round, playerId)), ctx);
}

function roundWithout({ players }: GameContext, round: Round, playerId: string): Round {
  const roles = { ...round.roles };
  delete roles[playerId];
  // The asker left: the turn goes to the next player in join order (the list wraps around).
  let { askerId, askedById, askingId, waitingForId } = round;
  if (askerId === playerId) {
    // `names` has everyone dealt in, in join order, those who left too.
    const order = Object.keys(round.names);
    const at = order.indexOf(playerId);
    const here = new Set(players.map((p) => p.id));
    askerId = [...order.slice(at + 1), ...order.slice(0, at)].find((id) => here.has(id))!;
    askedById = null;
    askingId = null; // a new asker, a new question
    waitingForId = null;
  } else if (askedById === playerId) {
    askedById = null;
  }
  // The player asked left: the question stays unanswered, the asker asks someone else.
  if (waitingForId === playerId) waitingForId = null;
  if (askingId === playerId) askingId = null;
  // Drop the player's own vote and every vote against them.
  const votes = Object.fromEntries(
    Object.entries(round.votes).filter(([voter, suspect]) => voter !== playerId && suspect !== playerId),
  );
  return { ...round, roles, votes, askerId, askedById, askingId, waitingForId };
}

/**
 * Live mode, the asker: chooses whom to ask, and everybody sees it. Not yourself, and not right back
 * whoever just asked you. The turn stays until the question has been asked (passTurn).
 */
export function chooseTarget(slot: SpySlot, ctx: GameContext, playerId: string, targetId: unknown): GameOutcome {
  const round = roundOf(slot);
  if (!round) return { ok: false, error: 'NO_GAME' };
  // Online, the asker writes to the player instead (askQuestion).
  if (round.online) return { ok: false, error: 'NOT_IN_THIS_MODE' };
  const error = turnError(ctx, round, playerId, targetId);
  if (error) return { ok: false, error };
  return { ok: true, slot: withRound(slot, { ...round, askingId: targetId as string }) };
}

/** Live mode, the asker: the question has been asked, the turn passes to the player chosen. */
export function passTurn(slot: SpySlot, ctx: GameContext, playerId: string): GameOutcome {
  const asking = askingNow(slot, playerId);
  if (!asking.ok) return asking;
  return { ok: true, slot: withRound(slot, nextTurn(asking.round, playerId, asking.targetId, ctx.now)) };
}

/** Live mode, the asker: takes the choice back, to ask somebody else. */
export function dropTarget(slot: SpySlot, playerId: string): GameOutcome {
  const asking = askingNow(slot, playerId);
  if (!asking.ok) return asking;
  return { ok: true, slot: withRound(slot, { ...asking.round, askingId: null }) };
}

/** Whom `playerId` is asking aloud, or why they aren't. */
function askingNow(
  slot: SpySlot,
  playerId: string,
): { ok: true; round: Round; targetId: string } | { ok: false; error: GameErrorCode } {
  const round = roundOf(slot);
  if (!round) return { ok: false, error: 'NO_GAME' };
  if (round.online) return { ok: false, error: 'NOT_IN_THIS_MODE' };
  if (round.askerId !== playerId) return { ok: false, error: 'NOT_YOUR_TURN' };
  if (round.askingId === null) return { ok: false, error: 'NOBODY_CHOSEN' };
  return { ok: true, round, targetId: round.askingId };
}

/** Why `playerId` can't ask `targetId` now, or null if they can. */
function turnError({ players }: GameContext, round: Round, playerId: string, targetId: unknown): GameErrorCode | null {
  if (round.askerId !== playerId) return 'NOT_YOUR_TURN';
  const isPlayer = players.some((p) => p.id === targetId);
  if (typeof targetId !== 'string' || !isPlayer || targetId === playerId || targetId === round.askedById) {
    return 'INVALID_TARGET';
  }
  return null;
}

/** The turn passes to the player asked; the question is written down for the statistics. */
function nextTurn(round: Round, askerId: string, targetId: string, at: number): Round {
  const turns = [...round.turns, { askerId, targetId, at }];
  return { ...round, askerId: targetId, askedById: askerId, askingId: null, turns };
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
 * Online mode, the asker: writes a question to a player (the same rules as chooseTarget). The turn
 * passes once they answer. The text lives only in the room's memory.
 */
export function askQuestion(slot: SpySlot, ctx: GameContext, playerId: string, targetId: unknown, text: unknown): GameOutcome {
  const round = roundOf(slot);
  if (!round) return { ok: false, error: 'NO_GAME' };
  const error = messageError(round, playerId, ctx.now) ?? turnError(ctx, round, playerId, targetId);
  if (error) return { ok: false, error };
  if (round.waitingForId) return { ok: false, error: 'AWAITING_ANSWER' };
  if (round.feed.length >= MAX_FEED_ENTRIES) return { ok: false, error: 'FEED_FULL' };
  const question = cleanMessage(text);
  if (!question) return { ok: false, error: 'INVALID_TEXT' };

  const nameOf = (id: string) => ctx.players.find((p) => p.id === id)!.name;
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
    slot: withRound(slot, {
      ...round,
      feed: [...round.feed, entry],
      waitingForId: entry.targetId,
      lastMessageAt: { ...round.lastMessageAt, [playerId]: ctx.now },
    }),
  };
}

/** Online mode, the player asked: answers the last question, and the turn passes to them. */
export function answerQuestion(slot: SpySlot, ctx: GameContext, playerId: string, text: unknown): GameOutcome {
  const round = roundOf(slot);
  if (!round) return { ok: false, error: 'NO_GAME' };
  const error = messageError(round, playerId, ctx.now);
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
    lastMessageAt: { ...round.lastMessageAt, [playerId]: ctx.now },
  };
  return { ok: true, slot: withRound(slot, nextTurn(answered, round.askerId, playerId, ctx.now)) };
}

/** Any player: vote that `suspectId` is the spy, or withdraw the vote with null. */
export function castVote(slot: SpySlot, ctx: GameContext, voterId: string, suspectId: unknown): GameOutcome {
  const round = roundOf(slot);
  if (!round) return { ok: false, error: 'NO_GAME' };

  const votes = { ...round.votes };
  if (suspectId === null) {
    delete votes[voterId];
  } else {
    const isPlayer = ctx.players.some((p) => p.id === suspectId);
    if (typeof suspectId !== 'string' || !isPlayer || suspectId === voterId) {
      return { ok: false, error: 'INVALID_VOTE' };
    }
    votes[voterId] = suspectId;
  }
  return { ok: true, slot: resolveVotes(withRound(slot, { ...round, votes }), ctx) };
}

/**
 * What typed guesses are compared by: only the letters and digits. Apostrophes, hyphens and spaces are
 * typed differently or not at all (Хом'як / Хомяк, Нью-Йорк / Нью Йорк, Тик-Ток / Тикток), and so is ґ.
 */
function guessKey(text: string): string {
  return textKey(text).replace(/[^\p{L}\p{N}]/gu, '').replace(/ґ/g, 'г');
}

/**
 * Spy only: name the location or word. With a list on the card the guess must be one of it;
 * without one the spy types it, and it counts regardless of case and spelling
 * trifles (guessKey). Any of the item's languages will do.
 * Right or wrong, the round ends.
 */
export function guessSecret(slot: SpySlot, ctx: GameContext, playerId: string, guess: unknown): GameOutcome {
  const round = roundOf(slot);
  if (!round) return { ok: false, error: 'NO_GAME' };
  if (round.spyId !== playerId) return { ok: false, error: 'NOT_SPY' };
  if (typeof guess !== 'string') return { ok: false, error: 'INVALID_GUESS' };

  const { list } = spyHint(round.mode, round.difficulty);
  const typed = guess.trim().replace(/\s+/g, ' ');
  const isGuess = (text: LocalText) =>
    allTexts(text).some((name) => (list ? name === guess : guessKey(name) === guessKey(typed)));

  const right = isGuess(round.location);
  const named = right ? round.location : round.choices.find(isGuess);
  if (list && named === undefined) return { ok: false, error: 'INVALID_GUESS' };
  if (typed.length === 0 || typed.length > MAX_GUESS_LENGTH) return { ok: false, error: 'INVALID_GUESS' };
  // A translated item is shown to everyone in their language, anything else as the spy wrote it.
  const said = typeof named === 'object' ? named : typed;
  const lastChance = round.lastChance !== null;
  const outcome: StoredResult['outcome'] = right
    ? { kind: 'spy-guessed', guess: said, lastChance }
    : { kind: lastChance ? 'spy-caught' : 'spy-missed', guess: said };
  return { ok: true, slot: finishRound(slot, ctx, round, outcome) };
}

/** Host only: end the round. Without a majority the spy got away and wins; in the last chance the spy is caught. */
export function endRound(slot: SpySlot, ctx: GameContext, playerId: string): GameOutcome {
  if (ctx.hostId !== playerId) return { ok: false, error: 'NOT_HOST' };
  const round = roundOf(slot);
  if (!round) return { ok: false, error: 'NO_GAME' };
  if (round.lastChance) return { ok: true, slot: caughtSilent(slot, ctx, round) };
  return { ok: true, slot: finishRound(slot, ctx, round, { kind: 'no-decision' }) };
}

/** Host only: from the results back to the lobby. */
export function backToLobby(slot: SpySlot, ctx: GameContext, playerId: string): GameOutcome {
  if (ctx.hostId !== playerId) return { ok: false, error: 'NOT_HOST' };
  if (!resultOf(slot)) return { ok: false, error: 'NO_RESULTS' };
  return { ok: true, slot: { ...slot, state: null } };
}
