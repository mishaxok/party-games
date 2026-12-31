// Writing the statistics of companies (tables of migration 4).
import { transaction, type Database } from '../db/database.js';
import { companyPlayers } from './players.js';
import type { RoundRecord } from './record.js';

export interface StatsStore {
  /** Writes the round in one transaction: all of it, or (on any error) nothing. Returns its id. */
  saveRound(record: RoundRecord): number;
}

export function createStatsStore(db: Database): StatsStore {
  const playersOf = companyPlayers(db);
  const insertRound = db.prepare(
    `INSERT INTO rounds (company_code, mode, difficulty, online, item, category, spy_id,
                         started_at, ended_at, duration_ms, winner, outcome, spy_guess)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     RETURNING id`,
  );
  const insertPack = db.prepare('INSERT INTO round_packs (round_id, pack_id, title) VALUES (?, ?, ?)');
  const insertPlayer = db.prepare('INSERT INTO round_players (round_id, player_id, role) VALUES (?, ?, ?)');
  const insertVote = db.prepare('INSERT INTO votes (round_id, voter_id, suspect_id) VALUES (?, ?, ?)');
  const insertTurn = db.prepare(
    'INSERT INTO turns (round_id, seq, asker_id, target_id, at_ms) VALUES (?, ?, ?, ?, ?)',
  );

  return {
    saveRound(record) {
      return transaction(db, () => {
        const idOf = playersOf(record.companyCode);
        // Players at the end first: their spelling of a name wins over a leaver's.
        for (const player of record.players) idOf(player.name);

        const { id: roundId } = insertRound.get(
          record.companyCode,
          record.mode,
          record.difficulty,
          record.online ? 1 : 0,
          record.item,
          record.category,
          idOf(record.spyName),
          record.startedAt,
          record.endedAt,
          record.durationMs,
          record.winner,
          record.outcome,
          record.spyGuess,
        ) as { id: number };

        for (const pack of record.packs) insertPack.run(roundId, pack.id, pack.title);
        for (const player of record.players) insertPlayer.run(roundId, idOf(player.name), player.role);
        for (const vote of record.votes) insertVote.run(roundId, idOf(vote.voterName), idOf(vote.suspectName));
        record.turns.forEach((turn, i) =>
          insertTurn.run(roundId, i + 1, idOf(turn.askerName), idOf(turn.targetName), turn.atMs),
        );
        return roundId;
      });
    },
  };
}
