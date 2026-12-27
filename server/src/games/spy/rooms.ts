// What "Spy" keeps in a room, and what of it each player may see. Pure, like core/rooms.ts.
import {
  MAX_PLAYERS,
  type Card,
  type FeedEntry,
  type PackLang,
  type RoomPhase,
  type RoundOutcome,
  type RoundResult,
  type RoomSettings,
  type RoomView,
  type SpyDifficulty,
  type SpyMode,
  spyHint,
} from '@party/shared';
import { commonView, type Entry, type GameSlot, type Room } from '../../core/rooms.js';
import { textIn, type LocalText } from '../../localText.js';
import { toLocationSetInfo, toWordSetInfo, type LocationSet, type SpyCatalog, type WordSet } from './content.js';

/** One question: who asked whom, and when (server time, ms). Kept for the statistics (stage 7). */
export interface Turn {
  askerId: string;
  targetId: string;
  at: number;
}

/** A round in progress. Secret: never sent to clients as a whole. */
export interface Round {
  /** Server time (ms since epoch) when the round started. */
  startedAt: number;
  /** Server time (ms since epoch) when the time runs out. */
  endsAt: number;
  durationMs: number;
  firstAskerId: string;
  /** Whose turn it is to ask now. */
  askerId: string;
  /** Who asked the current asker (they can't be asked right back); null at the start. */
  askedById: string | null;
  /** Every question of the round, in order. */
  turns: Turn[];
  /** Online mode: questions and answers are written in the game. */
  online: boolean;
  /** Online mode: the texts. Only in memory, only during the round. */
  feed: FeedEntry[];
  /** Online mode: who has to answer the last question, or null. */
  waitingForId: string | null;
  /** Online mode: when each player last sent a message (server time, ms), for the rate limit. */
  lastMessageAt: Record<string, number>;
  mode: SpyMode;
  difficulty: SpyDifficulty;
  /** The location, or the word in words mode. */
  location: LocalText;
  /** Its category (`## category` or the pack's title): the spy sees it if spyHint says so. */
  category: LocalText;
  spyId: string;
  /**
   * Everyone dealt in, by player id: names stay known for the statistics even after a player
   * leaves mid-round (nobody joins during a round).
   */
  names: Record<string, string>;
  /** The packs the round was dealt from (id and title), for the statistics. */
  packs: { id: string; title: string }[];
  /** Role of every non-spy player, by player id (none in words mode). */
  roles: Record<string, LocalText>;
  /** Every location (or word) of the chosen sets, each once: the spy's list, if spyHint shows it. */
  choices: LocalText[];
  /** voter id -> suspect id. */
  votes: Record<string, string>;
}

/** Results before they are put into a player's language. */
export type StoredResult = Omit<RoundResult, 'location' | 'outcome'> & {
  location: LocalText;
  outcome: Exclude<RoundOutcome, { guess: string }> | { kind: 'spy-guessed' | 'spy-missed'; guess: LocalText };
};

export interface SpyMemory {
  /** Rounds started in this room so far. */
  roundNumber: number;
  /** The host's own packs brought into this room: copies, so later edits of a pack don't reach it. */
  customSets: LocationSet[];
  customWordSets: WordSet[];
}

/** A round being played, or the results of the last one. */
export type SpyState = { phase: 'playing'; round: Round } | { phase: 'results'; result: StoredResult };

export type SpySlot = GameSlot<RoomSettings, SpyMemory, SpyState>;
export type SpyRoom = Room<SpySlot>;

/** "Spy" in a room that has just opened. */
export function newSpySlot(
  settings: RoomSettings,
  customSets: LocationSet[] = [],
  customWordSets: WordSet[] = [],
): SpySlot {
  return { settings, memory: { roundNumber: 0, customSets, customWordSets }, state: null };
}

export function phaseOf(room: SpyRoom): RoomPhase {
  return room.game.state?.phase ?? 'lobby';
}

/** The round being played, or null. */
export function roundOf(room: SpyRoom): Round | null {
  const { state } = room.game;
  return state?.phase === 'playing' ? state.round : null;
}

/** The results on the screen, or null. */
export function resultOf(room: SpyRoom): StoredResult | null {
  const { state } = room.game;
  return state?.phase === 'results' ? state.result : null;
}

export function withGame(room: SpyRoom, change: Partial<SpySlot>): SpyRoom {
  return { ...room, game: { ...room.game, ...change } };
}

export function withRound(room: SpyRoom, round: Round): SpyRoom {
  return withGame(room, { state: { phase: 'playing', round } });
}

/** Nobody joins mid-round: they would have no card. */
export function spyEntry(room: SpyRoom): Entry {
  return { closed: roundOf(room) !== null, maxPlayers: MAX_PLAYERS };
}

/** Everything this room can play: the built-in sets, then its own packs. */
export function roomCatalog(room: SpyRoom, catalog: SpyCatalog): SpyCatalog {
  const { customSets, customWordSets } = room.game.memory;
  return {
    sets: [...catalog.sets, ...customSets],
    wordSets: [...catalog.wordSets, ...customWordSets],
  };
}

/** More than half of all players. */
export function votesNeeded(playerCount: number): number {
  return Math.floor(playerCount / 2) + 1;
}

/** The secret card of one player, or null outside a round. */
export function cardFor(room: SpyRoom, playerId: string): Card | null {
  const round = roundOf(room);
  if (!round) return null;
  const lang = room.players.find((p) => p.id === playerId)?.lang;
  if (!lang) return null;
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

function resultIn(result: StoredResult, lang: PackLang): RoundResult {
  const { outcome } = result;
  return structuredClone({
    ...result,
    location: textIn(result.location, lang),
    outcome: 'guess' in outcome ? { ...outcome, guess: textIn(outcome.guess, lang) } : outcome,
  });
}

/** The room as `viewerId` may see it, in their language: everything public plus their own card. */
export function toRoomView(room: SpyRoom, viewerId: string): RoomView {
  const lang = room.players.find((p) => p.id === viewerId)?.lang ?? 'ru';
  const { settings, memory } = room.game;
  const round = roundOf(room);
  const result = resultOf(room);
  return {
    ...commonView(room, viewerId),
    settings: {
      ...settings,
      locationSetIds: [...settings.locationSetIds],
      wordSetIds: [...settings.wordSetIds],
    },
    phase: phaseOf(room),
    roundNumber: memory.roundNumber,
    round: round
      ? {
          endsAt: round.endsAt,
          durationMs: round.durationMs,
          firstAskerId: round.firstAskerId,
          askerId: round.askerId,
          askedById: round.askedById,
          turnCount: round.turns.length,
          feed: round.feed.map((entry) => ({ ...entry })),
          waitingForId: round.waitingForId,
          votes: { ...round.votes },
          votesNeeded: votesNeeded(room.players.length),
        }
      : null,
    result: result ? resultIn(result, lang) : null,
    card: cardFor(room, viewerId),
    // Names and sizes only: the locations, roles and words stay on the server.
    customSets: toLocationSetInfo(memory.customSets, lang),
    customWordSets: toWordSetInfo(memory.customWordSets, lang),
  };
}
