// What each player may see. The only way out for what state.ts keeps: explicit fields only.
import type { WhoCard, WhoGameView, WhoResults, WhoTrip } from '@party/shared';
import type { GameContext, Viewer } from '../../core/game.js';
import type { CardView } from './cards/card.js';
import { CARD_MODULES } from './cards/index.js';
import type { WhoContent } from './content.js';
import { allowedStops, FINAL_ID } from './plan.js';
import { lobbyLine } from './narrator.js';
import type { Points } from './scoring.js';
import { adultsOf } from './settings.js';
import { tripOf, type CurrentCard, type Finished, type Trip, type WhoSlot } from './state.js';
import { isFinal, jokersLeft, nextForAllAt, swapUntil, tableOf, timesOf, WAIT_PLAYERS_MS } from './trip.js';

export type WhoLobbyView = Pick<WhoGameView, 'settings' | 'tripNumber' | 'stopsAvailable' | 'adults' | 'avatars' | 'line' | 'ownPacks'>;
export type WhoPlayView = Pick<WhoGameView, 'trip' | 'results'>;

export function whoLobbyView(slot: WhoSlot, { playerId }: Viewer, ctx: GameContext, content: WhoContent): WhoLobbyView {
  const adults = adultsOf(slot, ctx.players);
  return {
    settings: { ...slot.settings, themes: [...slot.settings.themes], packIds: [...slot.settings.packIds] },
    // The questions are a surprise for everybody but their author.
    ownPacks: slot.memory.packs.map(({ id, title, cards }) => ({ id, title, questions: cards.length })),
    tripNumber: slot.memory.tripNumber,
    stopsAvailable: allowedStops(content, slot.settings).length,
    avatars: { ...slot.memory.avatars },
    line: lineOf(slot, ctx, content),
    // Only how many: who has not agreed is nobody's business.
    adults: adults && {
      confirmed: adults.length,
      total: ctx.players.length,
      mine: playerId !== null && adults.includes(playerId),
    },
  };
}

/** What the narrator says now: the same for everybody. */
function lineOf(slot: WhoSlot, { players }: GameContext, { lines }: WhoContent): string | null {
  if (!slot.state) return lobbyLine(lines, players.length);
  return slot.state.phase === 'playing' ? slot.state.trip.line : slot.state.finished.line;
}

/** Anonymous: here the points of the others would tell what they have chosen. */
const ONLY_OWN_POINTS: readonly CardView['type'][] = ['truthWorld', 'truthHero', 'twoTruths', 'whose'];

function cardView(slot: WhoSlot, trip: Trip, current: CurrentCard, playerId: string | null): WhoCard {
  const { card, data, heroId, swapped, cancelled } = current;
  const module = CARD_MODULES[card.type];
  const waitsFor = module.waitsFor(data);
  const named = (text: string) => text.replaceAll('{hero}', () => (heroId === null ? '' : trip.names[heroId]!));
  const revealed = trip.step.kind === 'reveal';
  const own = module.view(card, data, playerId, revealed);
  // Points and jokers would tell who voted how: they wait for the table.
  const hidden = trip.anonymous && own.type === 'vote';
  const forEverybody = (view: CardView): CardView => {
    switch (view.type) {
      case 'sync':
        return view;
      // The name may be in an option as well as in the question.
      case 'hero':
        return { ...view, options: view.options.map(named) };
      case 'vote':
        return { ...view, votes: hidden ? null : view.votes };
      case 'quip':
      case 'remix': {
        const { battle } = view;
        if (!battle?.outcome || !trip.anonymous) return view;
        return { ...view, battle: { ...battle, outcome: { ...battle.outcome, votes: null } } };
      }
      case 'mimic':
        return view.outcome && trip.anonymous ? { ...view, outcome: { ...view.outcome, votes: null } } : view;
      case 'passItOn':
        return view.outcome && trip.anonymous ? { ...view, outcome: { ...view.outcome, votes: null } } : view;
      case 'doodle':
        return view.outcome && trip.anonymous ? { ...view, outcome: { ...view.outcome, votes: null } } : view;
      case 'warp':
        return view.outcome && trip.anonymous ? { ...view, outcome: { ...view.outcome, votes: null } } : view;
      case 'context':
        return view.outcome && trip.anonymous ? { ...view, outcome: { ...view.outcome, votes: null } } : view;
      case 'twoTruths': {
        const { watching, outcome } = view;
        if (!trip.anonymous) return view;
        return { ...view, watching: watching && { ...watching, choices: null }, outcome: outcome && { ...outcome, choices: null } };
      }
      case 'whose':
        return view.outcome && trip.anonymous ? { ...view, outcome: { ...view.outcome, choices: null } } : view;
      case 'truthHero': {
        // The hero has left: what they wrote about themselves goes with them.
        if (cancelled) return { ...view, options: null, own: null, outcome: null };
        const { watching, outcome } = view;
        if (!trip.anonymous) return view;
        return { ...view, watching: watching && { ...watching, choices: null }, outcome: outcome && { ...outcome, choices: null } };
      }
      case 'truthWorld':
        return view.outcome && trip.anonymous ? { ...view, outcome: { ...view.outcome, choices: null } } : view;
    }
  };
  // Here the points would tell it too, but only the others' points: how many have believed is on the screens.
  const pointsOf = (points: Points) => (trip.anonymous && ONLY_OWN_POINTS.includes(own.type) ? { [playerId ?? '']: points[playerId ?? ''] ?? 0 } : { ...points });
  const left = jokersLeft(trip, slot.settings, playerId);
  return {
    ...forEverybody(own),
    number: trip.position.card + 1,
    total: trip.plan[trip.position.stop]!.cards.length,
    text: 'text' in own ? own.text : named('text' in card ? card.text : ''),
    swapped,
    swapUntil: swapUntil(trip, playerId),
    answered: { count: waitsFor.filter((id) => module.hasAnswered(data, id)).length, total: waitsFor.length },
    cancelled,
    joker: left === null || playerId === null ? null : { left, mine: current.jokers.includes(playerId) },
    points: revealed && !hidden && current.points ? pointsOf(current.points) : null,
    jokers: revealed && !hidden && current.points ? [...current.jokers] : null,
    isMatch: trip.program === 'sync' && revealed && !cancelled ? module.matched!(data) : null,
  };
}

export function whoView(slot: WhoSlot, { playerId }: Viewer, ctx: GameContext, content: WhoContent): WhoPlayView {
  const trip = tripOf(slot);
  const results = slot.state?.phase === 'results' ? resultsView(slot.state.finished) : null;
  return { trip: trip && tripView(slot, trip, playerId, ctx, content), results };
}

function resultsView({ program, early, stops, cards, table, titles, matches, portraits }: Finished): WhoResults {
  return {
    program, early, stops, cards, table, titles, matches,
    portraits: portraits.map(({ ownerId, photo, drawings }) => ({ ownerId, photo, drawings: drawings.map(({ id }) => id) })),
  };
}

function tripView(slot: WhoSlot, trip: Trip, playerId: string | null, ctx: GameContext, content: WhoContent): WhoTrip {
  const { step, plan, position, current, fewSince } = trip;
  const title = content.stops.find(({ id }) => id === plan[position.stop]!.id)?.title ?? null;
  return {
    program: trip.program,
    stop: { number: position.stop + 1, total: plan.filter(({ id }) => id !== FINAL_ID).length, title, times: timesOf(trip), isFinal: isFinal(trip) },
    anonymous: trip.anonymous,
    table: step.kind === 'table' && trip.program !== 'sync' ? tableOf(trip, ctx) : null,
    matches: step.kind === 'table' && trip.program === 'sync' ? trip.stopMatches : null,
    step: {
      id: step.id,
      kind: step.kind,
      endsAt: step.endsAt,
      durationMs: step.endsAt === null ? null : step.endsAt - step.startedAt,
      nextForAllAt: step.kind === 'choice' ? null : nextForAllAt(trip),
    },
    intro: step.kind === 'intro' && title !== null ? trip.intro : null,
    card: current && cardView(slot, trip, current, playerId),
    names: { ...trip.names },
    endsWithoutPlayersAt: fewSince === null ? null : fewSince + WAIT_PLAYERS_MS,
  };
}
