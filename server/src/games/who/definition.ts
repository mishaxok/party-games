// "Кто из нас?" as a game of the platform: the rules are in trip.ts, plan.ts and settings.ts, this
// only connects them.
import { finalOf, WHO, type WhoCatalogInfo, type WhoErrorCode } from '@party/shared';
import type { GameDefinition } from '../../core/game.js';
import type { Metrics } from '../../metrics.js';
import type { TripStore } from '../../stats/whoStore.js';
import { giveAvatar } from './avatars.js';
import type { WhoContents } from './content.js';
import { addOwnPack, restoreSlot, toKeep, withOwnCards } from './ownPacks.js';
import { parseWhoMove, type WhoMove } from './moves.js';
import { tripRecord } from './record.js';
import { catalogOf, changeSettings, confirmAdult, defaultSettings, questionsIn } from './settings.js';
import { newWhoSlot, tripOf, type WhoSlot } from './state.js';
import { answer, backToLobby, canStart, deadlineOf, draft, drawingOn, lookAgain, next, photosOf, playerLeft, sayIsSame, startTrip, swapCard, takePhoto } from './trip.js';
import { whoLobbyView, whoView, type WhoLobbyView, type WhoPlayView } from './view.js';

export type WhoDefinition = GameDefinition<WhoSlot, WhoMove, WhoErrorCode, WhoCatalogInfo, WhoLobbyView, WhoPlayView>;

export interface WhoServices {
  metrics: Pick<Metrics, 'programStarted' | 'tripStarted' | 'tripFinished' | 'cardPlayed' | 'error'>;
  /** Where the finished trips of companies are written. Without it, nothing is. */
  trips?: TripStore;
}

export function whoGame(contents: WhoContents, { metrics, trips }: WhoServices): WhoDefinition {
  // The stops are the same in every language.
  const catalog = catalogOf(contents.ru);
  const contentOf = (slot: WhoSlot) => contents[slot.settings.lang];
  const playedIn = (slot: WhoSlot) => withOwnCards(contentOf(slot), slot);
  return {
    info: WHO,
    newSlot: (lang) => newWhoSlot(defaultSettings(questionsIn(lang))),
    restoreSlot,
    toKeep,
    addPack: addOwnPack,
    changeSettings,
    catalog: () => catalog,
    canStart: (slot, ctx) => canStart(slot, ctx, playedIn(slot)),
    start: (slot, ctx) => startTrip(slot, ctx, playedIn(slot)),
    playerJoined: giveAvatar,
    parseMove: parseWhoMove,
    reduce(slot, action, ctx) {
      const played = playedIn(slot);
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
    photos: {
      take: (slot, playerId, photoId, ctx) => takePhoto(slot, ctx, playerId, photoId, playedIn(slot)),
      needed: photosOf,
    },
    drawing: drawingOn,
    deadline: deadlineOf,
    phase: (state) => state.phase,
    // A phone that comes back finds its place and its points, however long it was away.
    keepsPlaces: () => true,
    lobbyView: (slot, viewer, ctx) => whoLobbyView(slot, viewer, ctx, contentOf(slot)),
    view: (slot, viewer, ctx) => whoView(slot, viewer, ctx, contentOf(slot)),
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
        log.info({ ...trip, program: is.program, ...(is.program === 'trip' && { length: settings.length, jokes: settings.jokes, whose: settings.whose, facts: settings.facts, heroTruth: settings.heroTruth, camera: settings.camera, final: finalOf(settings) }), level: settings.level, pace: settings.pace, lang: settings.lang }, 'trip started');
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
