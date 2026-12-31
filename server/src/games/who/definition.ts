// "Кто из нас?" as a game of the platform: the rules are in trip.ts, plan.ts and settings.ts, this
// only connects them.
import { WHO, type WhoCatalogInfo, type WhoErrorCode } from '@party/shared';
import type { GameDefinition } from '../../core/game.js';
import type { Metrics } from '../../metrics.js';
import type { TripStore } from '../../stats/whoStore.js';
import { giveAvatar } from './avatars.js';
import type { WhoContent } from './content.js';
import { addOwnPack, restoreSlot, toKeep, withOwnCards } from './ownPacks.js';
import { parseWhoMove, type WhoMove } from './moves.js';
import { tripRecord } from './record.js';
import { catalogOf, changeSettings, confirmAdult, defaultSettings } from './settings.js';
import { newWhoSlot, tripOf, type WhoSlot } from './state.js';
import { answer, backToLobby, canStart, deadlineOf, draft, lookAgain, next, playerLeft, sayIsSame, startTrip, swapCard } from './trip.js';
import { whoLobbyView, whoView, type WhoLobbyView, type WhoPlayView } from './view.js';

export type WhoDefinition = GameDefinition<WhoSlot, WhoMove, WhoErrorCode, WhoCatalogInfo, WhoLobbyView, WhoPlayView>;

export interface WhoServices {
  metrics: Pick<Metrics, 'programStarted' | 'tripStarted' | 'tripFinished' | 'cardPlayed' | 'error'>;
  /** Where the finished trips of companies are written. Without it, nothing is. */
  trips?: TripStore;
}

export function whoGame(content: WhoContent, { metrics, trips }: WhoServices): WhoDefinition {
  const catalog = catalogOf(content);
  return {
    info: WHO,
    newSlot: () => newWhoSlot(defaultSettings()),
    restoreSlot,
    toKeep,
    addPack: addOwnPack,
    changeSettings,
    catalog: () => catalog,
    canStart: (slot, ctx) => canStart(slot, ctx, withOwnCards(content, slot)),
    start: (slot, ctx) => startTrip(slot, ctx, withOwnCards(content, slot)),
    playerJoined: giveAvatar,
    parseMove: parseWhoMove,
    reduce(slot, action, ctx) {
      const played = withOwnCards(content, slot);
      if (action.type === 'playerLeft') return { ok: true, slot: playerLeft(slot, ctx, action.playerId, played) };
      if (action.type !== 'player') return { ok: true, slot: lookAgain(slot, ctx, played) };
      const { playerId, move } = action;
      switch (move.type) {
        case 'answer':
          return answer(slot, ctx, playerId, move.step, move.answer, move.joker, played);
        case 'draft':
          return draft(slot, ctx, playerId, move.step, move.texts, played);
        case 'next':
          return next(slot, ctx, playerId, move.step, played);
        case 'swap':
          return swapCard(slot, ctx, playerId, move.step, played);
        case 'same':
          return sayIsSame(slot, ctx, playerId, move.step, played);
        case 'confirmAdult':
          return confirmAdult(slot, playerId);
        case 'toLobby':
          return backToLobby(slot, ctx, playerId);
      }
    },
    deadline: deadlineOf,
    phase: (state) => state.phase,
    // A phone that comes back finds its place and its points, however long it was away.
    keepsPlaces: () => true,
    lobbyView: (slot, viewer, ctx) => whoLobbyView(slot, viewer, ctx, content),
    view: (slot, viewer, ctx) => whoView(slot, viewer, ctx, content),
    /** Numbers and settings only: no names, no answers, no questions. Names go to a company's statistics alone. */
    onChange(before, after, { log, now }) {
      const from = before.game.state?.phase;
      const { state, settings, memory } = after.game;
      const [was, is] = [tripOf(before.game), tripOf(after.game)];
      if (was && is?.current && is.cardsPlayed > was.cardsPlayed) metrics.cardPlayed(is.current.card.type);
      if (from === state?.phase) return;
      const trip = { room: after.code, trip: memory.tripNumber, players: after.players.length };
      if (is) {
        metrics.programStarted(is.program);
        if (is.program === 'trip') metrics.tripStarted(settings.length);
        log.info({ ...trip, program: is.program, ...(is.program === 'trip' && { length: settings.length, jokes: settings.jokes, whose: settings.whose, facts: settings.facts, heroTruth: settings.heroTruth, final: settings.final }), level: settings.level, pace: settings.pace }, 'trip started');
      }
      else if (state?.phase === 'results') {
        const { program, early, stops, cards } = state.finished; // not the table: it has names
        if (program === 'trip') metrics.tripFinished(settings.length, early ? 'early' : 'full');
        log.info({ ...trip, program, early, stops, cards }, 'trip finished');
      }
      const finished = trips && tripRecord(before, after, now);
      if (!finished) return;
      try {
        log.info({ room: after.code, tripId: trips.saveTrip(finished) }, 'trip saved');
      } catch (error) {
        // The game goes on: a lost trip in the statistics is better than a stuck room.
        log.error({ err: error, room: after.code }, 'trip not saved');
        metrics.error('trip_not_saved');
      }
    },
  };
}
