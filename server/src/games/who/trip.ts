// The trip itself: stops, cards and steps, the time, "Next", other questions, lost connections.
// Pure: (slot, action, ctx) → slot. What is on a card is its module's (cards/).
import {
  MIN_ANONYMOUS_PLAYERS,
  NEXT_FOR_ALL_MS,
  SWAP_MS,
  WHO_PACE,
  maxPlayersOf,
  minPlayersOf,
  finalOf,
  stopsNeeded,
  type Artwork,
  type WhoErrorCode,
  type WhoMatches,
  type WhoProgram,
  type WhoSettings,
  type WhoStepKind,
} from '@party/shared';
import type { GameContext, SlotResult } from '../../core/game.js';
import { shuffle } from '../../random.js';
import { onlyHere } from './avatars.js';
import { changeQuestion, type AboutUsData } from './cards/aboutUs.js';
import { CARD_MODULES } from './cards/index.js';
import type { WhoContent } from './content.js';
import { addGuesses } from './knowing.js';
import { endHappenings, jokerHappenings, lineFor, tableHappenings, type Happening } from './narrator.js';
import {
  aboutUsPlan, allowedStops, anotherCard, buildPlan, cardById, dealAboutUs, dealContext, dealDoodle, dealFact, dealFinal, dealHeroTruth, dealMimic, dealPassItOn, dealQuips, dealWarp,
  dealRemix, dealRound, dealTopics, dealWhose, FINAL_ID, finalStop,
  jokesPlan, liesPlan, nextHero, questionAboutUs, syncCard, syncPlan, type Questions, type TripCard,
} from './plan.js';
import { add, JOKER, JOKERS, LAST_STOP, multiply, ranking, type Points } from './scoring.js';
import { adultsOf } from './settings.js';
import { tripOf, type CurrentCard, type PlannedStop, type Trip, type WhoSlot } from './state.js';
import { addFacts, addPlaces, answering } from './tally.js';
import { deedsOf, giveTitles } from './titles.js';

/** A step waits this long for a phone that has gone offline, then goes on without it. */
export const WAIT_OFFLINE_MS = 15_000;
/** Too few players are here: the trip waits for them this long. */
export const WAIT_PLAYERS_MS = 60_000;
/** The narrator says nothing about the last one to answer before this much of the card's time. */
export const WAITING_LINE_MS = 10_000;
/** The phones' clocks are a little off: a tap this much too early or too late is fine. */
const CLOCK_SLACK_MS = 500;

type Result = SlotResult<WhoSlot, WhoErrorCode>;
type Content = Pick<WhoContent, 'lines' | 'triples' | 'facts' | 'topics' | 'silentOn' | 'sync' | 'remix' | 'context' | 'mimic' | 'doodle' | 'warp'> & Questions;

const refuse = (error: WhoErrorCode): Result => ({ ok: false, error });
const withTrip = (slot: WhoSlot, trip: Trip): WhoSlot => ({ ...slot, state: { phase: 'playing', trip } });

export function canStart(slot: WhoSlot, ctx: GameContext, content: Content): { ok: true } | { ok: false; error: WhoErrorCode } {
  if (tripOf(slot)) return { ok: false, error: 'GAME_IN_PROGRESS' };
  if (ctx.players.length < minPlayersOf(slot.settings.program)) return { ok: false, error: 'NOT_ENOUGH_PLAYERS' };
  const most = maxPlayersOf(slot.settings.program);
  if (most !== null && ctx.players.length > most) return { ok: false, error: 'TOO_MANY_PLAYERS' };
  if (allowedStops(content, slot.settings).length < stopsNeeded(slot.settings)) return { ok: false, error: 'NOT_ENOUGH_STOPS' };
  const adults = adultsOf(slot, ctx.players);
  if (adults && adults.length < ctx.players.length) return { ok: false, error: 'NOT_ALL_ADULTS' };
  return { ok: true };
}

const NO_MATCHES: WhoMatches = { matched: 0, cards: 0 };
/** They go from stop to stop; an evening has rounds. */
const hasStops = (program: WhoProgram): program is 'trip' | 'sync' => program === 'trip' || program === 'sync';

export function startTrip(slot: WhoSlot, ctx: GameContext, content: Content): WhoSlot {
  const tripNumber = slot.memory.tripNumber + 1;
  const started = { ...slot, memory: { ...slot.memory, tripNumber, avatars: onlyHere(slot.memory.avatars, ctx) } };
  const { program } = slot.settings;
  const trip: Trip = {
    program,
    plan: planOf(slot, ctx, content),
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
    matches: NO_MATCHES,
    stopMatches: NO_MATCHES,
    jokersUsed: {},
    tallies: {},
    places: {},
    knowing: [],
    line: null,
    said: [],
    lastPlaceSaid: false,
    waitingSaid: false,
    fewSince: null,
    at: ctx.now,
  };
  return settle(openStop(started, trip, 0, ctx, content), ctx, content);
}

function planOf({ settings, memory }: WhoSlot, ctx: GameContext, content: Content): PlannedStop[] {
  switch (settings.program) {
    case 'trip': {
      const stops = buildPlan(content, settings, memory, ctx.random, ctx.players.length);
      const final = finalOf(settings);
      return final ? [...stops, finalStop(final)] : stops;
    }
    case 'jokes':
      return jokesPlan();
    case 'lies':
      return liesPlan();
    case 'aboutUs':
      return aboutUsPlan();
    case 'sync':
      return syncPlan(content, settings, memory, ctx.random);
  }
}

/** The next step of the trip begins now. */
function newStep(slot: WhoSlot, trip: Trip, kind: WhoStepKind, ctx: GameContext, durationMs: number | null = null): Trip {
  const stepCount = trip.stepCount + 1;
  const endsAt = durationMs === null ? null : ctx.now + durationMs;
  return { ...trip, stepCount, line: null, step: { id: `${slot.memory.tripNumber}-${stepCount}`, kind, startedAt: ctx.now, endsAt } };
}

function openStop(slot: WhoSlot, trip: Trip, index: number, ctx: GameContext, content: Content): WhoSlot {
  const { id } = trip.plan[index]!;
  if (!hasStops(trip.program) || isFinal({ ...trip, position: { stop: index, card: -1 } })) {
    const round = newStep(slot, { ...trip, position: { stop: index, card: -1 }, current: null, stopScores: {}, waitingSaid: false }, 'intro', ctx);
    return withTrip(slot, isLastStop(round) ? say(round, [{ event: 'final_start', name: null }], ctx, content) : round);
  }
  const seenStops = [...slot.memory.seenStops.filter((seen) => seen !== id), id];
  const next = { ...trip, position: { stop: index, card: -1 }, current: null, stopScores: {}, stopMatches: NO_MATCHES, waitingSaid: false, intro: introOf(id, trip, ctx, content) };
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
  const next: Trip = {
    ...trip,
    current: { card, heroId: hero, data, shownAt: ctx.now, swapped, cancelled: false, jokers: [], points: null, answering: {} },
    lastHero: hero ?? trip.lastHero,
  };
  return askFor(slot, next, ctx);
}

/** What the room has seen comes again only when there is nothing new. */
function remember(slot: WhoSlot, trip: Trip): [WhoSlot, Trip] {
  const { card, data } = trip.current!;
  const ids = CARD_MODULES[card.type].shownIds?.(data) ?? ('ids' in card ? card.ids : [card.id]);
  const seenCards = [...slot.memory.seenCards.filter((seen) => !ids.includes(seen)), ...ids];
  const shown = [...trip.shown, ...ids.filter((id) => !trip.shown.includes(id))];
  return [{ ...slot, memory: { ...slot.memory, seenCards } }, { ...trip, shown }];
}

/** The next answers to the card on the screens: of many cards the only ones. */
function askFor(before: WhoSlot, asking: Trip, ctx: GameContext): WhoSlot {
  const [slot, trip] = remember(before, asking);
  const { card, data } = trip.current!;
  const durationMs = Math.round(CARD_MODULES[card.type].seconds(data) * WHO_PACE[slot.settings.pace] * 1000);
  return withTrip(slot, newStep(slot, trip, 'choice', ctx, durationMs));
}

function openCard(slot: WhoSlot, trip: Trip, index: number, ctx: GameContext, content: Content): WhoSlot {
  const { stop } = trip.position;
  const opened: Trip = { ...trip, position: { stop, card: index } };
  const known = { except: cardsOfTrip(trip), seen: slot.memory.seenCards };
  if (trip.program === 'jokes') {
    return showCard(slot, opened, dealRound(content, slot.settings.level, { round: stop, ...known }, ctx.players, ctx.random), ctx);
  }
  const { type, id } = trip.plan[stop]!.cards[index]!;
  if (trip.program === 'lies') {
    const card = dealTopics(content, id, known, ctx.players.length, ctx.random);
    return showCard(slot, opened, card, ctx, { heroId: isLastStop(trip) ? lastOf(trip, ctx) : nextHero(ctx.players, trip, ctx.random) });
  }
  if (type === 'aboutUs') return showCard(slot, opened, dealAboutUs(content, id, slot.settings.level, known, ctx.players, ctx.random), ctx);
  if (type === 'twoTruths') {
    // An evening has no length to choose: its final is that of a normal trip.
    const length = trip.program === 'trip' ? slot.settings.length : 'normal';
    return showCard(slot, opened, dealFinal(length, fromLast(trip, ctx), ctx.random), ctx);
  }
  if (type === 'passItOn') return showCard(slot, opened, dealPassItOn(slot.settings.length, ctx.players, ctx.random), ctx);
  if (type === 'truthWorld') return showCard(slot, opened, dealFact(content, id, ctx.players.length, ctx.random), ctx);
  if (type === 'remix') return showCard(slot, opened, dealRemix(content, id, slot.settings.level, known, ctx.players, ctx.random), ctx);
  if (type === 'context') return showCard(slot, opened, dealContext(content, id, slot.settings.level, known, ctx.players, ctx.random), ctx);
  if (type === 'mimic') return showCard(slot, opened, dealMimic(content, id, slot.settings.level, known, ctx.random), ctx);
  if (type === 'doodle') return showCard(slot, opened, dealDoodle(content, id, slot.settings.level, known, ctx.players, ctx.random), ctx);
  if (type === 'warp') return showCard(slot, opened, dealWarp(content, id, slot.settings.level, known, ctx.random), ctx);
  if (type === 'sync') return showCard(slot, opened, syncCard(content, id), ctx);
  const planned = cardById(content, id);
  if (planned.type === 'truthHero') return showCard(slot, opened, dealHeroTruth(planned, ctx.players.length, ctx.random), ctx);
  if (planned.type === 'whose') return showCard(slot, opened, dealWhose(planned, ctx.players, ctx.random), ctx);
  const card = planned.type === 'quip' ? dealQuips(content, slot.settings, {
    stopId: trip.plan[stop]!.id,
    first: planned.id,
    ...known,
  }, ctx.players, ctx.random) : planned;
  return showCard(slot, opened, card, ctx);
}

/** What has been shown on it and what is still ahead. */
const cardsOfTrip = ({ shown, plan }: Trip) => new Set([...shown, ...plan.flatMap((stop) => stop.cards.map(({ id }) => id))]);

/** Who is where: those who are still in the room, offline too. */
export const tableOf = ({ scores, stopScores, position }: Trip, ctx: GameContext) =>
  ranking(ctx.players, scores, stopScores, position.stop === 0);

/** The final is their chance: one of those with the fewest points chooses the topic, if they are here. */
function lastOf(trip: Trip, ctx: GameContext): string {
  const here = ctx.players.filter((p) => p.offlineSince === null);
  const table = ranking(here.length > 0 ? here : ctx.players, trip.scores, {});
  const last = table.filter(({ place }) => place === table.at(-1)!.place);
  return last[Math.floor(ctx.random() * last.length)]!.playerId;
}

/** Everybody, from the last place to the first: the leader is not known till the end. By chance among equals. */
const fromLast = (trip: Trip, ctx: GameContext) =>
  shuffle(ranking(ctx.players, trip.scores, {}), ctx.random).sort((a, b) => b.place - a.place).map(({ playerId }) => playerId);

/** How many times the points of this stop or round count. */
export function timesOf(trip: Trip): number {
  switch (trip.program) {
    case 'jokes':
    case 'lies':
      return trip.position.stop + 1;
    case 'aboutUs':
    case 'sync':
      return 1;
    case 'trip':
      return isLastStop(trip) && !isFinal(trip) ? LAST_STOP : 1;
  }
}

/** Of an evening: its final. Of a trip: the final, or, without it, the last stop, which counts double, and jokers can't make it four times. */
export const isLastStop = ({ position, plan }: Trip) => position.stop === plan.length - 1;

/** "Two truths and a lie" or "pass it on", after all the stops of a trip, or the first of them after an evening of lies about us. */
export const isFinal = ({ position, plan }: Trip) => plan[position.stop]!.id === FINAL_ID;

/** The narrator's line about the first of these that has one left, if any. */
function say(trip: Trip, happenings: readonly Happening[], ctx: GameContext, { lines, silentOn }: Content): Trip {
  const isPassing = trip.plan[trip.position.stop]!.cards.some(({ type }) => type === 'passItOn');
  const outOfPlace = trip.program === 'trip' ? (isPassing ? silentOn.passItOn : []) : silentOn[trip.program];
  const silent = [...trip.said, ...outOfPlace];
  const line = lineFor(lines, happenings, silent, ctx.random);
  return line ? { ...trip, line: line.text, said: [...trip.said, line.template] } : trip;
}

/** The reveal is over: has the card matched? */
function withMatch(trip: Trip): Trip {
  const { program, step, current } = trip;
  if (program !== 'sync' || step.kind !== 'reveal' || !current || current.cancelled) return trip;
  const matched = CARD_MODULES[current.card.type].matched!(current.data) ? 1 : 0;
  const more = (matches: WhoMatches) => ({ matched: matches.matched + matched, cards: matches.cards + 1 });
  return { ...trip, matches: more(trip.matches), stopMatches: more(trip.stopMatches) };
}

function finish(slot: WhoSlot, trip: Trip, ctx: GameContext, content: Content, early: boolean): WhoSlot {
  const { stop, card } = trip.position;
  const stops = card >= trip.plan[stop]!.cards.length ? stop + 1 : stop;
  if (trip.program === 'sync') {
    const { matches } = withMatch(trip);
    const { line } = say({ ...trip, line: null }, [{ event: 'sync_end', name: null }], ctx, content);
    return { ...slot, state: { phase: 'results', finished: { program: trip.program, early, stops, cards: trip.cardsPlayed, table: [], titles: {}, matches, portraits: [], line } } };
  }
  const table = tableOf(trip, ctx);
  // The last table is in `places` already, unless the trip has ended in the middle of a stop.
  const places = trip.step.kind === 'table' ? trip.places : addPlaces(trip.places, table);
  const left = (id: string) => JOKERS[slot.settings.length] - (trip.jokersUsed[id] ?? 0);
  const titles = giveTitles(deedsOf(table.map((row) => row.playerId), trip.tallies, places, left), trip);
  const { line } = say({ ...trip, line: null }, endHappenings(table), ctx, content);
  const portraits = trip.current ? (CARD_MODULES[trip.current.card.type].keepsakes?.(trip.current.data) ?? []) : [];
  return { ...slot, state: { phase: 'results', finished: { program: trip.program, early, stops, cards: trip.cardsPlayed, table, titles, matches: null, portraits, line } } };
}

/** Everybody has answered, or the time is over: the answers are shown. */
function endChoice(slot: WhoSlot, trip: Trip, answered: CurrentCard, ctx: GameContext, content: Content): WhoSlot {
  const module = CARD_MODULES[answered.card.type];
  const current: CurrentCard = module.endStep ? { ...answered, data: module.endStep(answered.data) } : answered;
  return goOnWith(slot, trip, current, ctx, content);
}

/** The card has moved on: it shows something, or asks again. */
function goOnWith(slot: WhoSlot, trip: Trip, current: CurrentCard, ctx: GameContext, content: Content): WhoSlot {
  const module = CARD_MODULES[current.card.type];
  if (module.isShown && !module.isShown(current.data)) return askFor(slot, { ...trip, current }, ctx);
  const needed = module.cannotDoWithout(current.data);
  const cancelled = current.cancelled || (needed !== null && !module.hasAnswered(current.data, needed));
  const next: Trip = { ...trip, current: { ...current, cancelled } };
  const happenings: Happening[] = [];
  // A cancelled card takes nobody's joker: it was not their fault.
  if (!cancelled) {
    // "In sync" has no points: the two play together.
    const points = trip.program === 'sync' ? {} : multiply(module.score(current.data), current.jokers, timesOf(trip));
    next.current = { ...current, cancelled, points };
    next.scores = add(trip.scores, points);
    next.stopScores = add(trip.stopScores, points);
    next.jokersUsed = add(trip.jokersUsed, Object.fromEntries(current.jokers.map((id) => [id, 1])));
    if (current.points === null) next.cardsPlayed++; // its first reveal
    next.tallies = addFacts(trip.tallies, module.facts(current.data));
    if (!trip.anonymous) next.knowing = addGuesses(trip.knowing, module.guessed?.(current.data) ?? []);
    // A minute of writing is no slow answer, and not everybody votes in a battle: only cards that ask once.
    if (!module.isShown) next.tallies = addFacts(next.tallies, factsOf(current, points));
    const nameOf = (id: string) => trip.names[id]!;
    happenings.push(...module.happenings(current.data, nameOf, trip.anonymous));
    if (!trip.anonymous) happenings.push(...jokerHappenings(points, current.jokers, nameOf));
    // Telepathy that has missed: the two may still agree that it hasn't.
    if (trip.program === 'sync' && (module.matched!(current.data) || !module.sayIsSame)) {
      happenings.push({ event: module.matched!(current.data) ? 'sync_match' : 'sync_miss', name: null });
    }
    // A cancelled card doesn't count: the hero is back in the queue.
    if (current.heroId) next.heroCounts = { ...trip.heroCounts, [current.heroId]: (trip.heroCounts[current.heroId] ?? 0) + 1 };
    const leaders = module.leaders(current.data);
    if (trip.position.card === 0 && leaders.length > 0) next.lastWinner = leaders[Math.floor(ctx.random() * leaders.length)]!;
  }
  const isLate = trip.step.endsAt !== null && ctx.now >= trip.step.endsAt;
  if (isLate && module.waitsFor(current.data).some((id) => !module.hasAnswered(current.data, id))) {
    happenings.push({ event: 'timeout', name: null });
  }
  const reveal = newStep(slot, next, 'reveal', ctx);
  // One line a card: it may have been about the one everybody waited for.
  return withTrip(slot, trip.line === null ? say(reveal, happenings, ctx, content) : reveal);
}

/** What the trip itself knows about the players' answers to this card. */
function factsOf({ answering: answers, jokers }: CurrentCard, points: Points) {
  return Object.fromEntries(
    Object.entries(answers).map(([id, { ms, changes }]) => {
      const jokerPoints = jokers.includes(id) ? (points[id] ?? 0) * (1 - 1 / JOKER) : 0;
      return [id, { answers: 1, thinkingMs: ms, changes, jokerPoints }];
    }),
  );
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
  if (module.isAway?.(data)) return false; // they come back with the photo
  const needed = module.cannotDoWithout(data);
  if (needed !== null && waiting.includes(needed) && isMissing(needed, ctx)) return true;
  // Nobody at all is here: let the time run, they may all be in the same tunnel.
  const somebodyIsHere = module.waitsFor(data).some((id) => !isMissing(id, ctx));
  return somebodyIsHere && waiting.every((id) => isMissing(id, ctx));
}

/** After whatever has happened: is the step over, is the whole trip? */
function settle(slot: WhoSlot, ctx: GameContext, content: Content): WhoSlot {
  const before = tripOf(slot);
  if (!before) return slot;
  const enough = minPlayersOf(before.program);
  if (ctx.players.length < enough) return finish(slot, before, ctx, content, true);
  const here = ctx.players.filter((p) => p.offlineSince === null).length;
  // Taking a photo they are away from the page, not from the game.
  const areAway = before.step.kind === 'choice' && before.current !== null && CARD_MODULES[before.current.card.type].isAway?.(before.current.data);
  const fewSince = here < enough && !areAway ? (before.fewSince ?? ctx.now) : null;
  if (fewSince !== null && ctx.now >= fewSince + WAIT_PLAYERS_MS) return finish(slot, before, ctx, content, true);
  const trip: Trip = { ...before, fewSince, at: ctx.now };
  if (trip.step.kind === 'choice' && trip.current && isChoiceOver(trip, trip.current, ctx)) {
    // The next answers may have nobody to wait for either.
    return settle(endChoice(slot, trip, trip.current, ctx, content), ctx, content);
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
  if (step.kind === 'choice' && current && !CARD_MODULES[current.card.type].isAway?.(current.data)) {
    const module = CARD_MODULES[current.card.type];
    for (const { id, offlineSince } of ctx.players) {
      if (offlineSince !== null && !module.hasAnswered(current.data, id)) moments.push(offlineSince + WAIT_OFFLINE_MS);
    }
  }
  const ahead = moments.filter((moment) => moment > at);
  return ahead.length > 0 ? Math.min(...ahead) : null;
}

/** The time has come, or somebody's phone went offline or came back. */
export function lookAgain(slot: WhoSlot, ctx: GameContext, content: Content): WhoSlot {
  return settle(slot, ctx, content);
}

export function playerLeft(slot: WhoSlot, ctx: GameContext, playerId: string, content: Content): WhoSlot {
  const memory = { ...slot.memory, adults: slot.memory.adults.filter((id) => id !== playerId) };
  const trip = tripOf(slot);
  if (!trip) {
    if (slot.state?.phase !== 'results') return { ...slot, memory: { ...memory, avatars: onlyHere(memory.avatars, ctx) } };
    // Their photo goes with them from the results, too.
    const portraits = slot.state.finished.portraits.map((portrait) => (portrait.ownerId === playerId ? { ...portrait, photo: null } : portrait));
    return { ...slot, memory, state: { ...slot.state, finished: { ...slot.state.finished, portraits } } };
  }
  let { current } = trip;
  // A card that has shown something may still ask for more, or show a photo of theirs.
  if (current && (trip.step.kind === 'choice' || CARD_MODULES[current.card.type].goOn || CARD_MODULES[current.card.type].photos)) {
    const data: unknown = CARD_MODULES[current.card.type].playerLeft(current.data, playerId);
    const jokers = current.jokers.filter((id) => id !== playerId);
    current = data === 'cancelled' ? { ...current, jokers, cancelled: true } : { ...current, jokers, data };
  }
  return settle(withTrip({ ...slot, memory }, { ...trip, current }), ctx, content);
}

/** How many jokers this player has, one on the card in play included; null: there can be none on it. */
export function jokersLeft(trip: Trip, { length }: WhoSettings, playerId: string | null): number | null {
  if (playerId === null || !trip.current || trip.current.heroId === playerId || isLastStop(trip) || trip.program === 'sync') return null;
  if (CARD_MODULES[trip.current.card.type].withoutJokers) return null;
  return JOKERS[length] - (trip.jokersUsed[playerId] ?? 0);
}

export function answer(
  slot: WhoSlot,
  ctx: GameContext,
  playerId: string,
  step: unknown,
  value: unknown,
  joker: unknown,
  content: Content,
): Result {
  const trip = tripOf(slot);
  if (!trip) return refuse('NO_GAME');
  if (trip.step.id !== step || trip.step.kind !== 'choice' || !trip.current) return refuse('STEP_OVER');
  const data: unknown = CARD_MODULES[trip.current.card.type].submit(trip.current.data, playerId, value);
  if (data === null || (joker !== undefined && typeof joker !== 'boolean')) return refuse('INVALID_ANSWER');
  if (joker && !jokersLeft(trip, slot.settings, playerId)) return refuse('NO_JOKER');
  // As with the answer, the last word counts: a joker can be taken back.
  const jokers = [...trip.current.jokers.filter((id) => id !== playerId), ...(joker ? [playerId] : [])];
  const { current } = trip;
  const answers = { ...current.answering, [playerId]: answering(current.answering[playerId], value, ctx.now - current.shownAt) };
  const answered = { ...trip, current: { ...current, data, jokers, answering: answers } };
  return { ok: true, slot: settle(withTrip(slot, hurry(answered, ctx, content)), ctx, content) };
}

/** What a player has typed so far. The others hear of it only if the player had answered: they wait again. */
export function draft(slot: WhoSlot, ctx: GameContext, playerId: string, step: unknown, texts: unknown, content: Content): Result {
  const trip = tripOf(slot);
  if (!trip) return refuse('NO_GAME');
  const { current } = trip;
  if (trip.step.id !== step || trip.step.kind !== 'choice' || !current) return refuse('STEP_OVER');
  const module = CARD_MODULES[current.card.type];
  const data: unknown = module.draft?.(current.data, playerId, texts) ?? null;
  if (data === null) return refuse('INVALID_ANSWER');
  const after = settle(withTrip(slot, { ...trip, current: { ...current, data } }), ctx, content);
  const quiet = !module.hasAnswered(current.data, playerId) && tripOf(after)?.step.id === step;
  return { ok: true, slot: after, quiet };
}

/** A photo of this player has come, not through the socket: it doesn't say for which step. */
export function takePhoto(slot: WhoSlot, ctx: GameContext, playerId: string, photoId: string, content: Content): Result {
  const trip = tripOf(slot);
  if (!trip) return refuse('NO_GAME');
  const { current } = trip;
  if (trip.step.kind !== 'choice' || !current) return refuse('STEP_OVER');
  const data: unknown = CARD_MODULES[current.card.type].takePhoto?.(current.data, playerId, photoId) ?? null;
  if (data === null) return refuse('INVALID_ACTION');
  return { ok: true, slot: settle(withTrip(slot, hurry({ ...trip, current: { ...current, data } }, ctx, content)), ctx, content) };
}

/** What the final has left for the results. */
const portraitsOf = ({ state }: WhoSlot) => (state?.phase === 'results' ? state.finished.portraits : []);

/** A drawing on the card in play or in the results, if this player may see it now. */
export function drawingOn(slot: WhoSlot, id: string, playerId: string): Artwork | null {
  const kept = portraitsOf(slot).flatMap(({ drawings }) => drawings).find((one) => one.id === id);
  if (kept) return kept.drawing;
  const current = tripOf(slot)?.current;
  return current ? (CARD_MODULES[current.card.type].drawing?.(current.data, id, playerId) ?? null) : null;
}

/** The photos on the card in play, gone with the next card, and those in the results. */
export function photosOf(slot: WhoSlot): readonly string[] {
  const current = tripOf(slot)?.current;
  if (!current) return portraitsOf(slot).flatMap(({ photo }) => photo ?? []);
  return CARD_MODULES[current.card.type].photos?.(current.data) ?? [];
}

/** Everybody waits for one player, and not for the first second: a line once a stop. It never says for whom. */
function hurry(trip: Trip, ctx: GameContext, content: Content): Trip {
  const { data, card } = trip.current!;
  const module = CARD_MODULES[card.type];
  const waiting = module.waitsFor(data).filter((id) => !module.hasAnswered(data, id)).length;
  if (waiting !== 1 || trip.waitingSaid || ctx.now < trip.step.startedAt + WAITING_LINE_MS) return trip;
  return { ...say(trip, [{ event: 'waiting', name: null }], ctx, content), waitingSaid: true };
}

/** From when everybody may press "Next", not only the host. */
export const nextForAllAt = ({ step }: Trip) => step.startedAt + NEXT_FOR_ALL_MS;

export function next(slot: WhoSlot, ctx: GameContext, playerId: string, step: unknown, content: Content): Result {
  const trip = tripOf(slot);
  if (!trip) return refuse('NO_GAME');
  if (trip.step.id !== step) return refuse('STEP_OVER');
  if (trip.step.kind === 'choice') return refuse('TOO_EARLY');
  if (playerId !== ctx.hostId && ctx.now < nextForAllAt(trip) - CLOCK_SLACK_MS) return refuse('TOO_EARLY');
  return { ok: true, slot: settle(turn(slot, trip, ctx, content), ctx, content) };
}

function turn(slot: WhoSlot, before: Trip, ctx: GameContext, content: Content): WhoSlot {
  const trip = withMatch(before);
  const { stop, card } = trip.position;
  const { current } = trip;
  const more: unknown = current ? (CARD_MODULES[current.card.type].goOn?.(current.data) ?? null) : null;
  if (current && more !== null) return goOnWith(slot, trip, { ...current, data: more }, ctx, content);
  const cards = trip.plan[stop]!.cards.length;
  if (card + 1 < cards) return openCard(slot, trip, card + 1, ctx, content);
  if (isFinal(trip)) return finish(slot, trip, ctx, content, false); // the results are its table
  if (card < cards) return openTable(slot, { ...trip, position: { stop, card: cards }, current: null }, ctx, content);
  return stop + 1 < trip.plan.length ? openStop(slot, trip, stop + 1, ctx, content) : finish(slot, trip, ctx, content, false);
}

function openTable(slot: WhoSlot, trip: Trip, ctx: GameContext, content: Content): WhoSlot {
  if (trip.program === 'sync') return withTrip(slot, newStep(slot, trip, 'table', ctx));
  const table = tableOf(trip, ctx);
  const happenings = tableHappenings(table, trip.lastPlaceSaid);
  const lastPlaceSaid = trip.lastPlaceSaid || happenings.some(({ event }) => event === 'last_place');
  const next = newStep(slot, { ...trip, places: addPlaces(trip.places, table), lastPlaceSaid }, 'table', ctx);
  return withTrip(slot, say(next, happenings, ctx, content));
}

/** "Telepathy": the two have written the same in other words. It counts when both say so. */
export function sayIsSame(slot: WhoSlot, ctx: GameContext, playerId: string, step: unknown, content: Content): Result {
  const trip = tripOf(slot);
  if (!trip) return refuse('NO_GAME');
  const { current } = trip;
  if (trip.step.id !== step || trip.step.kind !== 'reveal' || !current) return refuse('STEP_OVER');
  const data: unknown = CARD_MODULES[current.card.type].sayIsSame?.(current.data, playerId) ?? null;
  if (data === null) return refuse('INVALID_ACTION');
  return { ok: true, slot: settle(withTrip(slot, { ...trip, current: { ...current, data } }), ctx, content) };
}

const isSwappable = ({ card, data }: CurrentCard, playerId: string) => CARD_MODULES[card.type].maySwap?.(data, playerId) ?? true;

/** Until when this player may ask for another question; null: they may not. */
export function swapUntil({ step, current, swappedBy }: Trip, playerId: string | null): number | null {
  if (step.kind !== 'choice' || !current || playerId === null || swappedBy.includes(playerId)) return null;
  if (!isSwappable(current, playerId)) return null;
  return current.shownAt + SWAP_MS;
}

/** Another question instead of this one, about the same hero: the answers are gone, the time begins again. */
export function swapCard(slot: WhoSlot, ctx: GameContext, playerId: string, step: unknown, content: Content): Result {
  const trip = tripOf(slot);
  if (!trip) return refuse('NO_GAME');
  const { current, position } = trip;
  if (trip.step.id !== step || trip.step.kind !== 'choice' || !current) return refuse('STEP_OVER');
  if (!isSwappable(current, playerId)) return refuse('SWAP_OVER'); // there is no such button
  if (trip.swappedBy.includes(playerId)) return refuse('SWAP_USED');
  if (ctx.now > current.shownAt + SWAP_MS + CLOCK_SLACK_MS) return refuse('SWAP_OVER');
  if (current.card.type === 'aboutUs') return swapOwnQuestion(slot, trip, current, ctx, playerId, content);
  const planned = trip.plan[position.stop]!;
  const other = anotherCard(
    content,
    slot.settings,
    {
      stopId: planned.id,
      type: current.card.type,
      except: cardsOfTrip(trip),
      seen: slot.memory.seenCards,
    },
    ctx.random,
  );
  if (!other || other.type === 'quip') return refuse('NO_OTHER_CARD');
  const card =
    other.type === 'truthHero' ? dealHeroTruth(other, ctx.players.length, ctx.random)
    : other.type === 'whose' ? dealWhose(other, ctx.players, ctx.random)
    : other;
  const cards = planned.cards.with(position.card, { type: card.type, id: card.id });
  const plan: PlannedStop[] = trip.plan.with(position.stop, { ...planned, cards });
  const changed = { ...trip, plan, swappedBy: [...trip.swappedBy, playerId] };
  return { ok: true, slot: settle(showCard(slot, changed, card, ctx, { heroId: current.heroId, swapped: true }), ctx, content) };
}

/** Everybody has a question of their own: only this one changes, and the time goes on. */
function swapOwnQuestion(slot: WhoSlot, trip: Trip, current: CurrentCard, ctx: GameContext, playerId: string, content: Content): Result {
  const known = { except: cardsOfTrip(trip), seen: slot.memory.seenCards };
  const hero = { name: trip.names[playerId]! };
  const question = questionAboutUs(content, slot.settings.level, known, hero, ctx.players.length, ctx.random);
  if (!question) return refuse('NO_OTHER_CARD');
  const data = changeQuestion(current.data as AboutUsData, playerId, question);
  const [after, changed] = remember(slot, { ...trip, current: { ...current, data }, swappedBy: [...trip.swappedBy, playerId] });
  return { ok: true, slot: settle(withTrip(after, changed), ctx, content) };
}

export function backToLobby(slot: WhoSlot, ctx: GameContext, playerId: string): Result {
  if (playerId !== ctx.hostId) return refuse('NOT_HOST');
  if (slot.state?.phase !== 'results') return refuse('NO_RESULTS');
  return { ok: true, slot: { ...slot, state: null } };
}
