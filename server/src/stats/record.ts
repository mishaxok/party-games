// What a company's finished round leaves in the statistics (SPEC 4 "Что записываем"):
// a plain object built from two states of the room. No database here, so it is easy to test.
import type { RoundOutcome, SpyDifficulty, SpyMode, Winner } from '@party/shared';
import { canonical, type LocalText } from '../localText.js';
import type { Moment } from '../core/game.js';
import { resultOf, roundOf, type SpySlot } from '../games/spy/state.js';

/** One round, by player names (a company's player is a name: stats/players.ts). */
export interface RoundRecord {
  companyCode: string;
  mode: SpyMode;
  difficulty: SpyDifficulty;
  online: boolean;
  /** The location, or the word: always its canonical (Russian) name, so each is counted once. */
  item: string;
  category: string;
  spyName: string;
  /** ISO 8601, UTC. */
  startedAt: string;
  endedAt: string;
  durationMs: number;
  winner: Winner;
  outcome: RoundOutcome['kind'];
  /**
   * What the spy named, if that decided the round. Not the wrong last try of a spy voted out: the
   * table has a guess only with 'spy-guessed' and 'spy-missed'.
   */
  spyGuess: string | null;
  packs: { id: string; title: string }[];
  /** Everyone at the end of the round, and the spy even if they left during the last chance; role: a civilian's role in the location. */
  players: { name: string; role: string | null }[];
  /** Final votes. */
  votes: { voterName: string; suspectName: string }[];
  /** Who asked whom, in order; ms since the start. Never the texts of online questions. */
  turns: { askerName: string; targetName: string; atMs: number }[];
}

/**
 * `before` is the room as it was, `after` as it is now (the round is in `before`, its results in
 * `after`). The record to save if `before` → `after` is a company's round coming to its results; null for
 * everything else: no round ended, an aborted round (back to the lobby, no results), an ordinary room.
 */
export function roundRecord(before: Moment<SpySlot>, after: Moment<SpySlot>, endedAt: number): RoundRecord | null {
  const round = roundOf(before.game);
  const result = resultOf(after.game);
  if (!round || !after.company || !result) return null;
  // Everyone dealt in has a name here, even if they left before the end.
  const nameOf = (id: string) => round.names[id] ?? '?';
  const guess = result.outcome.kind === 'spy-guessed' || result.outcome.kind === 'spy-missed' ? canonical(result.outcome.guess) : null;

  return {
    companyCode: after.code,
    mode: round.mode,
    difficulty: round.difficulty,
    online: round.online,
    item: canonical(round.location),
    category: canonical(round.category),
    spyName: nameOf(round.spyId),
    startedAt: new Date(round.startedAt).toISOString(),
    endedAt: new Date(endedAt).toISOString(),
    durationMs: Math.max(0, endedAt - round.startedAt),
    winner: result.winner,
    outcome: result.outcome.kind,
    spyGuess: guess,
    packs: round.packs.map((pack) => ({ ...pack })),
    players: [
      ...after.players.map((p) => ({ name: p.name, role: canonicalOrNull(round.roles[p.id]) })),
      ...(after.players.some((p) => p.id === round.spyId) ? [] : [{ name: nameOf(round.spyId), role: null }]),
    ],
    // From the results, not from `before`: the vote that ended the round is only there.
    votes: result.votes.flatMap(({ voterName, suspectName }) => (suspectName ? [{ voterName, suspectName }] : [])),
    turns: round.turns.map((turn) => ({
      askerName: nameOf(turn.askerId),
      targetName: nameOf(turn.targetId),
      atMs: Math.max(0, turn.at - round.startedAt),
    })),
  };
}

function canonicalOrNull(text: LocalText | undefined): string | null {
  return text === undefined ? null : canonical(text);
}
