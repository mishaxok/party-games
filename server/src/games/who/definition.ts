// "Кто из нас?" as a game of the platform: the rules are in trip.ts, plan.ts and settings.ts, this
// only connects them.
import { WHO, type WhoCatalogInfo, type WhoErrorCode } from '@party/shared';
import type { GameDefinition } from '../../core/game.js';
import type { Metrics } from '../../metrics.js';
import { giveAvatar } from './avatars.js';
import type { WhoContent } from './content.js';
import { parseWhoMove, type WhoMove } from './moves.js';
import { catalogOf, changeSettings, confirmAdult, defaultSettings } from './settings.js';
import { newWhoSlot, tripOf, type WhoSlot } from './state.js';
import { answer, backToLobby, canStart, deadlineOf, draft, lookAgain, next, playerLeft, sayIsSame, startTrip, swapCard } from './trip.js';
import { whoLobbyView, whoView, type WhoLobbyView, type WhoPlayView } from './view.js';

export type WhoDefinition = GameDefinition<WhoSlot, WhoMove, WhoErrorCode, WhoCatalogInfo, WhoLobbyView, WhoPlayView>;

export function whoGame(content: WhoContent, { metrics }: { metrics: Pick<Metrics, 'programStarted' | 'tripStarted' | 'tripFinished' | 'cardPlayed'> }): WhoDefinition {
  const catalog = catalogOf(content);
  return {
    info: WHO,
    newSlot: () => newWhoSlot(defaultSettings()),
    // Its rooms can't be pinned yet, so there is nothing to restore.
    restoreSlot: () => newWhoSlot(defaultSettings()),
    changeSettings,
    catalog: () => catalog,
    canStart: (slot, ctx) => canStart(slot, ctx, content),
    start: (slot, ctx) => startTrip(slot, ctx, content),
    playerJoined: giveAvatar,
    parseMove: parseWhoMove,
    reduce(slot, action, ctx) {
      if (action.type === 'playerLeft') return { ok: true, slot: playerLeft(slot, ctx, action.playerId, content) };
      if (action.type !== 'player') return { ok: true, slot: lookAgain(slot, ctx, content) };
      const { playerId, move } = action;
      switch (move.type) {
        case 'answer':
          return answer(slot, ctx, playerId, move.step, move.answer, move.joker, content);
        case 'draft':
          return draft(slot, ctx, playerId, move.step, move.texts, content);
        case 'next':
          return next(slot, ctx, playerId, move.step, content);
        case 'swap':
          return swapCard(slot, ctx, playerId, move.step, content);
        case 'same':
          return sayIsSame(slot, ctx, playerId, move.step, content);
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
    /** Numbers and settings only: no names, no answers, no questions. */
    onChange(before, after, { log }) {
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
    },
  };
}
