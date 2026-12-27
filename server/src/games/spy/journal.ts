// What "Spy" leaves behind when a room changes: logs, metrics and a company's statistics.
import type { GameDefinition, Moment } from '../../core/game.js';
import type { Metrics } from '../../metrics.js';
import { roundRecord } from '../../stats/record.js';
import type { StatsStore } from '../../stats/store.js';
import { resultOf, roundOf, type SpySlot } from './state.js';

export interface SpyServices {
  /** Where the finished rounds of companies are written. Without it, nothing is. */
  stats?: StatsStore;
  /** Counters for /metrics on the internal port. Without them, nothing is counted. */
  metrics?: Metrics;
}

type OnChange = NonNullable<GameDefinition<SpySlot, never, never, object, object, object>['onChange']>;

export function spyJournal({ stats, metrics }: SpyServices): OnChange {
  /**
   * Only the room code, counts and outcome kinds: names, tokens, the location and guesses stay out
   * of the logs. The metrics get no room code either, only the mode and the winner.
   */
  function report(before: Moment<SpySlot>, after: Moment<SpySlot>, log: Parameters<OnChange>[2]['log']): void {
    const room = after.code;
    const from = before.game.state?.phase;
    const to = after.game.state?.phase;
    if (from === to) return;
    const result = resultOf(after.game);
    if (to === 'playing') {
      const { settings, memory } = after.game;
      log.info(
        { room, round: memory.roundNumber, players: after.players.length, mode: settings.mode, difficulty: settings.difficulty },
        'round started',
      );
      metrics?.roundStarted(settings.mode);
    } else if (result) {
      const { winner, outcome } = result;
      const turns = roundOf(before.game)?.turns.length ?? 0;
      log.info({ room, round: result.roundNumber, winner, outcome: outcome.kind, turns }, 'round finished');
      metrics?.roundFinished(result.mode, winner);
    } else if (from === 'playing') {
      log.info({ room, players: after.players.length }, 'round aborted');
    }
  }

  return (before, after, { log, now }) => {
    report(before, after, log);
    // A company's round has just finished: its statistics go to the database.
    const finished = stats && roundRecord(before, after, now);
    if (!finished) return;
    try {
      const roundId = stats.saveRound(finished);
      log.info({ room: after.code, roundId }, 'round saved');
    } catch (error) {
      // The game goes on: a lost round in the statistics is better than a stuck room.
      log.error({ err: error, room: after.code }, 'round not saved');
      metrics?.error('round_not_saved');
    }
  };
}
