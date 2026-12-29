// "Spy" as a game of the platform: the rules are in game.ts and settings.ts, this only connects them.
import { SPY, type GameErrorCode, type SpyCatalogInfo } from '@party/shared';
import type { GameDefinition } from '../../core/game.js';
import { toLocationSetInfo, toWordSetInfo, type SpyCatalog } from './content.js';
import {
  answerQuestion,
  askQuestion,
  backToLobby,
  canStart,
  castVote,
  chooseTarget,
  dropTarget,
  endRound,
  guessSecret,
  passTurn,
  playerLeft,
  startRound,
} from './game.js';
import { spyJournal, type SpyServices } from './journal.js';
import { parseSpyMove, type SpyMove } from './moves.js';
import { addCustomSet, defaultSettings, restoreSettings, toCustomSet, updateSettings } from './settings.js';
import { newSpySlot, type SpySlot } from './state.js';
import { spyLobbyView, spyView, type SpyLobbyView, type SpyView } from './view.js';

type Definition = GameDefinition<SpySlot, SpyMove, GameErrorCode, SpyCatalogInfo, SpyLobbyView, SpyView>;
export type SpyDefinition = Definition & Required<Pick<Definition, 'addPack' | 'onChange'>>;

/** `catalog`: the built-in sets. */
export function spyGame(catalog: SpyCatalog, services: SpyServices = {}): SpyDefinition {
  return {
    info: SPY,
    newSlot: () => newSpySlot(defaultSettings(catalog)),
    restoreSlot(saved, ownerPacks) {
      const { settings, customSets, customWordSets } = restoreSettings(saved, catalog, ownerPacks.map(toCustomSet));
      return newSpySlot(settings, customSets, customWordSets);
    },
    changeSettings: (slot, patch) => updateSettings(slot, patch, catalog),
    addPack: (slot, pack) => addCustomSet(slot, toCustomSet(pack)),
    catalog: (lang) => ({
      locationSets: toLocationSetInfo(catalog.sets, lang),
      wordSets: toWordSetInfo(catalog.wordSets, lang),
    }),
    canStart,
    start: (slot, ctx) => startRound(slot, ctx, catalog),
    parseMove: parseSpyMove,
    reduce(slot, action, ctx) {
      if (action.type === 'playerLeft') return { ok: true, slot: playerLeft(slot, ctx, action.playerId) };
      // Someone offline keeps their turn and their vote: the round waits for them.
      if (action.type !== 'player') return { ok: true, slot };
      const { playerId, move } = action;
      switch (move.type) {
        case 'ask':
          return chooseTarget(slot, ctx, playerId, move.targetId);
        case 'asked':
          return passTurn(slot, ctx, playerId);
        case 'unask':
          return dropTarget(slot, playerId);
        case 'question':
          return askQuestion(slot, ctx, playerId, move.targetId, move.text);
        case 'answer':
          return answerQuestion(slot, ctx, playerId, move.text);
        case 'vote':
          return castVote(slot, ctx, playerId, move.suspectId);
        case 'guess':
          return guessSecret(slot, ctx, playerId, move.guess);
        case 'end':
          return endRound(slot, ctx, playerId);
        case 'toLobby':
          return backToLobby(slot, ctx, playerId);
      }
    },
    // The timer only shows the time: when it is over, the players finish the round themselves.
    deadline: () => null,
    phase: (state) => state.phase,
    lobbyView: spyLobbyView,
    view: spyView,
    onChange: spyJournal(services),
  };
}
