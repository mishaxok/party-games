// What each player may see of "Spy", in their language. The only way out for what state.ts keeps.
import { spyHint, type Card, type PackLang, type RoomView, type RoundResult } from '@party/shared';
import type { GameContext, Viewer } from '../../core/game.js';
import { textIn, type LocalText } from '../../localText.js';
import { toLocationSetInfo, toWordSetInfo } from './content.js';
import { votesNeeded } from './game.js';
import { resultOf, roundOf, type Round, type SpySlot, type StoredResult } from './state.js';

export type SpyLobbyView = Pick<RoomView, 'settings' | 'roundNumber' | 'customSets' | 'customWordSets'>;
export type SpyView = Pick<RoomView, 'round' | 'result' | 'card'>;

/** The secret card of one player; null for a spectator. */
function cardFor(round: Round, { playerId, lang }: Viewer): Card | null {
  if (playerId === null) return null;
  if (round.spyId === playerId) {
    const hint = spyHint(round.mode, round.difficulty);
    return {
      isSpy: true,
      mode: round.mode,
      category: hint.category ? textIn(round.category, lang) : null,
      choices: hint.list ? choicesIn(round.choices, lang) : null,
    };
  }
  const isSpy = false;
  if (round.mode === 'words') return { isSpy, mode: 'words', word: textIn(round.location, lang) };
  const role = round.roles[playerId];
  if (role === undefined) return null;
  return { isSpy, mode: 'locations', location: textIn(round.location, lang), role: textIn(role, lang) };
}

/** The spy's list: every name once, alphabetical in the player's language. */
function choicesIn(choices: readonly LocalText[], lang: PackLang): string[] {
  return [...new Set(choices.map((text) => textIn(text, lang)))].sort((a, b) => a.localeCompare(b, lang));
}

function outcomeIn(outcome: StoredResult['outcome'], lang: PackLang): RoundResult['outcome'] {
  switch (outcome.kind) {
    case 'spy-caught':
      return { ...outcome, guess: outcome.guess === null ? null : textIn(outcome.guess, lang) };
    case 'spy-guessed':
      return { ...outcome, guess: textIn(outcome.guess, lang) };
    case 'spy-missed':
      return { ...outcome, guess: textIn(outcome.guess, lang) };
    default:
      return outcome;
  }
}

function resultIn(result: StoredResult, lang: PackLang): RoundResult {
  return structuredClone({
    ...result,
    location: textIn(result.location, lang),
    outcome: outcomeIn(result.outcome, lang),
  });
}

export function spyLobbyView({ settings, memory }: SpySlot, { lang }: Viewer): SpyLobbyView {
  return {
    settings: {
      ...settings,
      locationSetIds: [...settings.locationSetIds],
      wordSetIds: [...settings.wordSetIds],
    },
    roundNumber: memory.roundNumber,
    // Names and sizes only: the locations, roles and words stay on the server.
    customSets: toLocationSetInfo(memory.customSets, lang),
    customWordSets: toWordSetInfo(memory.customWordSets, lang),
  };
}

/** Everything public plus the viewer's own card. */
export function spyView(slot: SpySlot, viewer: Viewer, ctx: GameContext): SpyView {
  const round = roundOf(slot);
  const result = resultOf(slot);
  return {
    // Explicit fields only: the location, the spy and the roles must never leave the server.
    round: round
      ? {
          endsAt: round.endsAt,
          durationMs: round.durationMs,
          firstAskerId: round.firstAskerId,
          askerId: round.askerId,
          askedById: round.askedById,
          askingId: round.askingId,
          turnCount: round.turns.length,
          feed: round.feed.map((entry) => ({ ...entry })),
          waitingForId: round.waitingForId,
          votes: { ...round.votes },
          votesNeeded: votesNeeded(ctx.players.length),
          // Who the spy is becomes public here, and not a moment earlier.
          lastChance: round.lastChance && {
            endsAt: round.lastChance.endsAt,
            spyId: round.spyId,
            spyName: round.names[round.spyId] ?? '?',
          },
        }
      : null,
    result: result ? resultIn(result, viewer.lang) : null,
    card: round ? cardFor(round, viewer) : null,
  };
}
