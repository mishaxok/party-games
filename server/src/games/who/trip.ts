// The trip itself: stops, cards and steps, the time, "Next", other questions, lost connections.
// Pure: (slot, action, ctx) → slot. What is on a card is its module's (cards/).
import {
  MIN_ANONYMOUS_PLAYERS,
  NEXT_FOR_ALL_MS,
  SWAP_MS,
  WHO,
  WHO_PACE,
  WHO_STOPS,
  type WhoErrorCode,
  type WhoSettings,
  type WhoStepKind,
} from '@party/shared';
import type { GameContext, SlotResult } from '../../core/game.js';
import { onlyHere } from './avatars.js';
import { CARD_MODULES } from './cards/index.js';
import type { WhoContent } from './content.js';
import { allowedStops, anotherCard, buildPlan, cardById, nextHero, type TripCard } from './plan.js';
import { add, JOKERS, multiply, ranking } from './scoring.js';
import { adultsOf } from './settings.js';
import { tripOf, type CurrentCard, type PlannedStop, type Trip, type WhoSlot } from './state.js';

/** A step waits this long for a phone that has gone offline, then goes on without it. */
export const WAIT_OFFLINE_MS = 15_000;
/** Too few players are here: the trip waits for them this long. */
export const WAIT_PLAYERS_MS = 60_000;
/** The phones' clocks are a little off: a tap this much too early or too late is fine. */
const CLOCK_SLACK_MS = 500;

type Result = SlotResult<WhoSlot, WhoErrorCode>;
type Content = Pick<WhoContent, 'stops'>;

const refuse = (error: WhoErrorCode): Result => ({ ok: false, error });
const withTrip = (slot: WhoSlot, trip: Trip): WhoSlot => ({ ...slot, state: { phase: 'playing', trip } });

export function canStart(slot: WhoSlot, ctx: GameContext, content: Content): { ok: true } | { ok: false; error: WhoErrorCode } {
  if (tripOf(slot)) return { ok: false, error: 'GAME_IN_PROGRESS' };
  if (ctx.players.length < WHO.minPlayers) return { ok: false, error: 'NOT_ENOUGH_PLAYERS' };
  if (allowedStops(content, slot.settings).length < WHO_STOPS[slot.settings.length]) return { ok: false, error: 'NOT_ENOUGH_STOPS' };
  const adults = adultsOf(slot, ctx.players);
  if (adults && adults.length < ctx.players.length) return { ok: false, error: 'NOT_ALL_ADULTS' };
  return { ok: true };
}

export function startTrip(slot: WhoSlot, ctx: GameContext, content: Content): WhoSlot {
  const tripNumber = slot.memory.tripNumber + 1;
  const started = { ...slot, memory: { ...slot.memory, tripNumber, avatars: onlyHere(slot.memory.avatars, ctx) } };
  const trip: Trip = {
    plan: buildPlan(content, slot.settings, slot.memory, ctx.random),
    position: { stop: 0, card: -1 },
    step: { id: '', kind: 'intro', startedAt: ctx.now, endsAt: null },
    stepCount: 0,
    intro: '',
    current: null,
    names: Object.fromEntries(ctx.players.map((p) => [p.id, p.name])),
    shown: [],
    heroCounts: {},
    lastHero: null,
    lastWinner: null,
    swappedBy: [],
    cardsPlayed: 0,
    anonymous: slot.settings.anonymous && ctx.players.length >= MIN_ANONYMOUS_PLAYERS,
    scores: {},
    stopScores: {},
    jokersUsed: {},
    fewSince: null,
    at: ctx.now,
  };
  return settle(openStop(started, trip, 0, ctx, content), ctx);
}

/** The next step of the trip begins now. */
function newStep(slot: WhoSlot, trip: Trip, kind: WhoStepKind, ctx: GameContext, durationMs: number | null = null): Trip {
  const stepCount = trip.stepCount + 1;
  const endsAt = durationMs === null ? null : ctx.now + durationMs;
  return { ...trip, stepCount, step: { id: `${slot.memory.tripNumber}-${stepCount}`, kind, startedAt: ctx.now, endsAt } };
}

function openStop(slot: WhoSlot, trip: Trip, index: number, ctx: GameContext, content: Content): WhoSlot {
  const { id } = trip.plan[index]!;
  const seenStops = [...slot.memory.seenStops.filter((seen) => seen !== id), id];
  const next = { ...trip, position: { stop: index, card: -1 }, current: null, stopScores: {}, intro: introOf(id, trip, ctx, content) };
  return withTrip({ ...slot, memory: { ...slot.memory, seenStops } }, newStep(slot, next, 'intro', ctx));
}

/** The story goes on about whoever was chosen at the last stop, if they are still here. */
function introOf(stopId: string, { lastWinner }: Trip, ctx: GameContext, content: Content): string {
  const { intros } = content.stops.find((stop) => stop.id === stopId)!;
  const winner = ctx.players.find((p) => p.id === lastWinner);
  const suitable = intros.filter((intro) => 'needs' in intro === Boolean(winner));
  const from = suitable.length > 0 ? suitable : intros.filter((intro) => !('needs' in intro));
  const { text } = from[Math.floor(ctx.random() * from.length)]!;
  return winner ? text.replaceAll('{lastWinner}', () => winner.name) : text;
}

/** Shows the card; `heroId`: who it is about, if that is decided already. */
function showCard(
  slot: WhoSlot,
  trip: Trip,
  card: TripCard,
  ctx: GameContext,
  { heroId, swapped = false }: { heroId?: string | null; swapped?: boolean } = {},
): WhoSlot {
  const module = CARD_MODULES[card.type];
  const hero = heroId ?? (module.hasHero ? nextHero(ctx.players, trip, ctx.random) : null);
  const data: unknown = module.begin(card, hero, ctx.players.map((p) => p.id));
  const seenCards = [...slot.memory.seenCards.filter((seen) => seen !== card.id), card.id];
  const next: Trip = {
    ...trip,
    current: { card, heroId: hero, data, shownAt: ctx.now, swapped, cancelled: false, jokers: [], points: null },
    shown: [...trip.shown, card.id],
    lastHero: hero ?? trip.lastHero,
  };
  const durationMs = Math.round(module.seconds(data) * WHO_PACE[slot.settings.pace] * 1000);
  return withTrip({ ...slot, memory: { ...slot.memory, seenCards } }, newStep(slot, next, 'choice', ctx, durationMs));
}

function openCard(slot: WhoSlot, trip: Trip, index: number, ctx: GameContext, content: Content): WhoSlot {
  const { stop } = trip.position;
  const card = cardById(content, trip.plan[stop]!.cards[index]!.id);
  return showCard(slot, { ...trip, position: { stop, card: index } }, card, ctx);
}

/** Who is where: those who are still in the room, offline too. */
export const tableOf = ({ scores, stopScores, position }: Trip, ctx: GameContext) =>
  ranking(ctx.players, scores, stopScores, position.stop === 0);

/** The last stop counts double, and jokers can't make it four times. */
export const isLastStop = ({ position, plan }: Trip) => position.stop === plan.length - 1;

function finish(slot: WhoSlot, trip: Trip, ctx: GameContext, early: boolean): WhoSlot {
  const { stop, card } = trip.position;
  const stops = card >= trip.plan[stop]!.cards.length ? stop + 1 : stop;
  return { ...slot, state: { phase: 'results', finished: { early, stops, cards: trip.cardsPlayed, table: tableOf(trip, ctx) } } };
}

/** Everybody has answered, or the time is over: the answers are shown. */
function endChoice(slot: WhoSlot, trip: Trip, current: CurrentCard, ctx: GameContext): WhoSlot {
  const module = CARD_MODULES[current.card.type];
  const needed = module.cannotDoWithout(current.data);
  const cancelled = current.cancelled || (needed !== null && !module.hasAnswered(current.data, needed));
  const next: Trip = { ...trip, current: { ...current, cancelled } };
  // A cancelled card takes nobody's joker: it was not their fault.
  if (!cancelled) {
    const points = multiply(module.score(current.data), current.jokers, isLastStop(trip));
    next.current = { ...current, cancelled, points };
    next.scores = add(trip.scores, points);
    next.stopScores = add(trip.stopScores, points);
    next.jokersUsed = add(trip.jokersUsed, Object.fromEntries(current.jokers.map((id) => [id, 1])));
    next.cardsPlayed++;
    // A cancelled card doesn't count: the hero is back in the queue.
    if (current.heroId) next.heroCounts = { ...trip.heroCounts, [current.heroId]: (trip.heroCounts[current.heroId] ?? 0) + 1 };
    const leaders = module.leaders(current.data);
    if (trip.position.card === 0 && leaders.length > 0) next.lastWinner = leaders[Math.floor(ctx.random() * leaders.length)]!;
  }
  return withTrip(slot, newStep(slot, next, 'reveal', ctx));
}

/** Offline for so long that nobody waits any more. */
function isMissing(playerId: string, ctx: GameContext): boolean {
  const player = ctx.players.find((p) => p.id === playerId);
  return !player || (player.offlineSince !== null && ctx.now - player.offlineSince >= WAIT_OFFLINE_MS);
}

function isChoiceOver({ step }: Trip, { card, data, cancelled }: CurrentCard, ctx: GameContext): boolean {
  if (cancelled || (step.endsAt !== null && ctx.now >= step.endsAt)) return true;
  const module = CARD_MODULES[card.type];
  const waiting = module.waitsFor(data).filter((id) => !module.hasAnswered(data, id));
  if (waiting.length === 0) return true;
  const needed = module.cannotDoWithout(data);
  if (needed !== null && waiting.includes(needed) && isMissing(needed, ctx)) return true;
  // Nobody at all is here: let the time run, they may all be in the same tunnel.
  const somebodyIsHere = module.waitsFor(data).some((id) => !isMissing(id, ctx));
  return somebodyIsHere && waiting.every((id) => isMissing(id, ctx));
}

/** After whatever has happened: is the step over, is the whole trip? */
function settle(slot: WhoSlot, ctx: GameContext): WhoSlot {
  const before = tripOf(slot);
  if (!before) return slot;
  if (ctx.players.length < WHO.minPlayers) return finish(slot, before, ctx, true);
  const here = ctx.players.filter((p) => p.offlineSince === null).length;
  const fewSince = here < WHO.minPlayers ? (before.fewSince ?? ctx.now) : null;
  if (fewSince !== null && ctx.now >= fewSince + WAIT_PLAYERS_MS) return finish(slot, before, ctx, true);
  const trip: Trip = { ...before, fewSince, at: ctx.now };
  if (trip.step.kind === 'choice' && trip.current && isChoiceOver(trip, trip.current, ctx)) {
    return endChoice(slot, trip, trip.current, ctx);
  }
  return withTrip(slot, trip);
}

/**
 * When something will happen by itself: the step's time, the end of waiting for a lost phone or for
 * too few players. Always after `trip.at`: what was due by then has been done.
 */
export function deadlineOf(slot: WhoSlot, ctx: GameContext): number | null {
  const trip = tripOf(slot);
  if (!trip) return null;
  const { step, current, fewSince, at } = trip;
  const moments: number[] = [];
  if (step.endsAt !== null) moments.push(step.endsAt);
  if (fewSince !== null) moments.push(fewSince + WAIT_PLAYERS_MS);
  if (step.kind === 'choice' && current) {
    const module = CARD_MODULES[current.card.type];
    for (const { id, offlineSince } of ctx.players) {
      if (offlineSince !== null && !module.hasAnswered(current.data, id)) moments.push(offlineSince + WAIT_OFFLINE_MS);
    }
  }
  const ahead = moments.filter((moment) => moment > at);
  return ahead.length > 0 ? Math.min(...ahead) : null;
}

/** The time has come, or somebody's phone went offline or came back. */
export function lookAgain(slot: WhoSlot, ctx: GameContext): WhoSlot {
  return settle(slot, ctx);
}

export function playerLeft(slot: WhoSlot, ctx: GameContext, playerId: string): WhoSlot {
  const memory = { ...slot.memory, adults: slot.memory.adults.filter((id) => id !== playerId) };
  const trip = tripOf(slot);
  if (!trip) return { ...slot, memory: slot.state ? memory : { ...memory, avatars: onlyHere(memory.avatars, ctx) } };
  let { current } = trip;
  if (current && trip.step.kind === 'choice') {
    const data: unknown = CARD_MODULES[current.card.type].playerLeft(current.data, playerId);
    const jokers = current.jokers.filter((id) => id !== playerId);
    current = data === 'cancelled' ? { ...current, jokers, cancelled: true } : { ...current, jokers, data };
  }
  return settle(withTrip({ ...slot, memory }, { ...trip, current }), ctx);
}

/** How many jokers this player has, one on the card in play included; null: there can be none on it. */
export function jokersLeft(trip: Trip, { length }: WhoSettings, playerId: string | null): number | null {
  if (playerId === null || !trip.current || trip.current.heroId === playerId || isLastStop(trip)) return null;
  return JOKERS[length] - (trip.jokersUsed[playerId] ?? 0);
}

export function answer(
  slot: WhoSlot,
  ctx: GameContext,
  playerId: string,
  step: unknown,
  value: unknown,
  joker: unknown = false,
): Result {
  const trip = tripOf(slot);
  if (!trip) return refuse('NO_GAME');
  if (trip.step.id !== step || trip.step.kind !== 'choice' || !trip.current) return refuse('STEP_OVER');
  const data: unknown = CARD_MODULES[trip.current.card.type].submit(trip.current.data, playerId, value);
  if (data === null || typeof joker !== 'boolean') return refuse('INVALID_ANSWER');
  if (joker && !jokersLeft(trip, slot.settings, playerId)) return refuse('NO_JOKER');
  // As with the answer, the last word counts: a joker can be taken back.
  const jokers = [...trip.current.jokers.filter((id) => id !== playerId), ...(joker ? [playerId] : [])];
  return { ok: true, slot: settle(withTrip(slot, { ...trip, current: { ...trip.current, data, jokers } }), ctx) };
}

/** From when everybody may press "Next", not only the host. */
export const nextForAllAt = ({ step }: Trip) => step.startedAt + NEXT_FOR_ALL_MS;

export function next(slot: WhoSlot, ctx: GameContext, playerId: string, step: unknown, content: Content): Result {
  const trip = tripOf(slot);
  if (!trip) return refuse('NO_GAME');
  if (trip.step.id !== step) return refuse('STEP_OVER');
  if (trip.step.kind === 'choice') return refuse('TOO_EARLY');
  if (playerId !== ctx.hostId && ctx.now < nextForAllAt(trip) - CLOCK_SLACK_MS) return refuse('TOO_EARLY');
  return { ok: true, slot: settle(turn(slot, trip, ctx, content), ctx) };
}

function turn(slot: WhoSlot, trip: Trip, ctx: GameContext, content: Content): WhoSlot {
  const { stop, card } = trip.position;
  const cards = trip.plan[stop]!.cards.length;
  if (card + 1 < cards) return openCard(slot, trip, card + 1, ctx, content);
  if (card < cards) return withTrip(slot, newStep(slot, { ...trip, position: { stop, card: cards }, current: null }, 'table', ctx));
  return stop + 1 < trip.plan.length ? openStop(slot, trip, stop + 1, ctx, content) : finish(slot, trip, ctx, false);
}

/** Until when this player may ask for another question; null: they may not. */
export function swapUntil({ step, current, swappedBy }: Trip, playerId: string | null): number | null {
  if (step.kind !== 'choice' || !current || playerId === null || swappedBy.includes(playerId)) return null;
  return current.shownAt + SWAP_MS;
}

/** Another question instead of this one, about the same hero: the answers are gone, the time begins again. */
export function swapCard(slot: WhoSlot, ctx: GameContext, playerId: string, step: unknown, content: Content): Result {
  const trip = tripOf(slot);
  if (!trip) return refuse('NO_GAME');
  const { current, position } = trip;
  if (trip.step.id !== step || trip.step.kind !== 'choice' || !current) return refuse('STEP_OVER');
  if (trip.swappedBy.includes(playerId)) return refuse('SWAP_USED');
  if (ctx.now > current.shownAt + SWAP_MS + CLOCK_SLACK_MS) return refuse('SWAP_OVER');
  const planned = trip.plan[position.stop]!;
  const card = anotherCard(
    content,
    slot.settings,
    {
      stopId: planned.id,
      type: current.card.type,
      except: new Set([...trip.shown, ...trip.plan.flatMap((stop) => stop.cards.map((c) => c.id))]),
      seen: slot.memory.seenCards,
    },
    ctx.random,
  );
  if (!card) return refuse('NO_OTHER_CARD');
  const cards = planned.cards.with(position.card, { type: card.type, id: card.id });
  const plan: PlannedStop[] = trip.plan.with(position.stop, { ...planned, cards });
  const changed = { ...trip, plan, swappedBy: [...trip.swappedBy, playerId] };
  return { ok: true, slot: settle(showCard(slot, changed, card, ctx, { heroId: current.heroId, swapped: true }), ctx) };
}

export function backToLobby(slot: WhoSlot, ctx: GameContext, playerId: string): Result {
  if (playerId !== ctx.hostId) return refuse('NOT_HOST');
  if (slot.state?.phase !== 'results') return refuse('NO_RESULTS');
  return { ok: true, slot: { ...slot, state: null } };
}
