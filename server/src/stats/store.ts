// Writing the statistics of companies (tables of migration 4).
import { transaction, type Database } from '../db/database.js';
import { playerKey } from './players.js';
import type { RoundRecord } from './record.js';

export interface StatsStore {
  /** Writes the round in one transaction: all of it, or (on any error) nothing. Returns its id. */
  saveRound(record: RoundRecord): number;
}

export function createStatsStore(db: Database): StatsStore {
  // A company's player is a name, case ignored: an existing row gets the newest spelling.
  const upsertPlayer = db.prepare(
    `INSERT INTO company_players (company_code, name, name_key) VALUES (?, ?, ?)
     ON CONFLICT (company_code, name_key) DO UPDATE SET name = excluded.name
     RETURNING id`,
  );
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
        // Each name once per round: player ids of the company, by name.
        const ids = new Map<string, number>();
        const idOf = (name: string): number => {
          const key = playerKey(name);
          let id = ids.get(key);
          if (id === undefined) {
            id = (upsertPlayer.get(record.companyCode, name, key) as { id: number }).id;
            ids.set(key, id);
          }
          return id;
        };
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
