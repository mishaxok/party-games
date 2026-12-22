// The statistics page of a company (SPEC 4), counted by SQLite over the tables of migration 4.
// Every query is explained step by step, in Russian, in docs/STATS-SQL.md.
//
// Conventions in the SQL below:
// - `winner = 'spy'` is 1 or 0 in SQLite, so sum(winner = 'spy') counts the spy's wins;
// - `1.0 * a / b`: dividing two integers would throw the fraction away (1 / 3 = 0);
// - a rate is ordered first, then the number of cases (more cases = more trust), then the name,
//   so equal rows always come in the same order;
// - `HAVING count(*) >= :min`: rankings by a share skip players and items with fewer cases
//   than MIN_SAMPLE (one lucky round would be "100%").
import { MIN_SAMPLE, type CompanyStats, type SpyMode } from '@party/shared';
import type { Database } from '../db/database.js';

export interface StatsQueries {
  /** Everything the statistics page shows. `minSample`: MIN_SAMPLE unless a test says otherwise. */
  companyStats(code: string, minSample?: number): CompanyStats;
}

export function createStatsQueries(db: Database): StatsQueries {
  // 1. How many rounds, how many the spy won, and the share.
  //    nullif(count(*), 0) turns 0 into NULL: no rounds → the share is NULL, not a division by zero.
  const totals = db.prepare(`
    SELECT count(*)                                          AS rounds,
           coalesce(sum(winner = 'spy'), 0)                  AS spy_wins,
           1.0 * sum(winner = 'spy') / nullif(count(*), 0)   AS spy_win_rate
    FROM rounds
    WHERE company_code = :code
  `);

  // 2. Each player as the spy: rounds.spy_id says who was the spy; one group per player.
  const spies = db.prepare(`
    SELECT p.name,
           count(*)                                AS rounds,
           sum(r.winner = 'spy')                   AS wins,
           1.0 * sum(r.winner = 'spy') / count(*)  AS win_rate
    FROM rounds AS r
    JOIN company_players AS p ON p.id = r.spy_id
    WHERE r.company_code = :code
    GROUP BY p.id
    HAVING count(*) >= :min
    ORDER BY win_rate DESC, rounds DESC, p.name
  `);

  // 3. Detectives: each final vote of a civilian, joined with its round to know the real spy.
  //    The spy's own votes are left out: they say nothing about finding the spy.
  const detectives = db.prepare(`
    SELECT p.name,
           count(*)                                       AS votes,
           sum(v.suspect_id = r.spy_id)                   AS on_spy,
           1.0 * sum(v.suspect_id = r.spy_id) / count(*)  AS accuracy
    FROM votes AS v
    JOIN rounds AS r          ON r.id = v.round_id
    JOIN company_players AS p ON p.id = v.voter_id
    WHERE r.company_code = :code
      AND v.voter_id <> r.spy_id
    GROUP BY p.id
    HAVING count(*) >= :min
    ORDER BY accuracy DESC, votes DESC, p.name
  `);

  // 4. Suspects: every round a player played (round_players), with the votes against them in it.
  //    LEFT JOIN keeps the rounds without a vote against them (they count as rounds, with 0 votes);
  //    a plain JOIN would drop them and make everyone look suspected in every round.
  //    count(v.voter_id) counts only real votes (NULL is skipped); count(DISTINCT round) the rounds.
  const suspects = db.prepare(`
    SELECT p.name,
           count(DISTINCT rp.round_id)                             AS rounds,
           count(v.voter_id)                                       AS votes_against,
           1.0 * count(v.voter_id) / count(DISTINCT rp.round_id)   AS per_round
    FROM round_players AS rp
    JOIN rounds AS r          ON r.id = rp.round_id
    JOIN company_players AS p ON p.id = rp.player_id
    LEFT JOIN votes AS v      ON v.round_id = rp.round_id AND v.suspect_id = rp.player_id
    WHERE r.company_code = :code
    GROUP BY p.id
    HAVING count(DISTINCT rp.round_id) >= :min
    ORDER BY per_round DESC, votes_against DESC, p.name
  `);

  // 5. Items: rounds grouped by the location or word (and mode: a word and a location may share a
  //    name). The more often the spy wins with it, the harder it is for civilians.
  const items = db.prepare(`
    SELECT mode,
           item,
           count(*)                              AS rounds,
           sum(winner = 'spy')                   AS spy_wins,
           1.0 * sum(winner = 'spy') / count(*)  AS spy_win_rate
    FROM rounds
    WHERE company_code = :code
    GROUP BY mode, item
    HAVING count(*) >= :min
    ORDER BY spy_win_rate DESC, rounds DESC, item
  `);

  // 6. Who gets asked: turns grouped by the player asked. The share needs the total of all groups:
  //    sum(count(*)) OVER () is a window function, it adds up count(*) over every row of the result.
  const asked = db.prepare(`
    SELECT p.name,
           count(*)                                   AS times_asked,
           1.0 * count(*) / sum(count(*)) OVER ()     AS share
    FROM turns AS t
    JOIN rounds AS r          ON r.id = t.round_id
    JOIN company_players AS p ON p.id = t.target_id
    WHERE r.company_code = :code
    GROUP BY p.id
    ORDER BY times_asked DESC, p.name
  `);

  type Row = Record<string, unknown>;
  const all = (statement: typeof totals, params: Record<string, string | number>) =>
    statement.all(params) as Row[];

  return {
    companyStats(code, minSample = MIN_SAMPLE) {
      const byCode = { code };
      const ranked = { code, min: minSample };
      const total = totals.get(byCode) as { rounds: number; spy_wins: number; spy_win_rate: number | null };
      return {
        rounds: total.rounds,
        spyWins: total.spy_wins,
        spyWinRate: total.spy_win_rate,
        spies: all(spies, ranked).map((r) => ({
          name: r.name as string,
          rounds: r.rounds as number,
          wins: r.wins as number,
          winRate: r.win_rate as number,
        })),
        detectives: all(detectives, ranked).map((r) => ({
          name: r.name as string,
          votes: r.votes as number,
          onSpy: r.on_spy as number,
          accuracy: r.accuracy as number,
        })),
        suspects: all(suspects, ranked).map((r) => ({
          name: r.name as string,
          rounds: r.rounds as number,
          votesAgainst: r.votes_against as number,
          perRound: r.per_round as number,
        })),
        items: all(items, ranked).map((r) => ({
          mode: r.mode as SpyMode,
          item: r.item as string,
          rounds: r.rounds as number,
          spyWins: r.spy_wins as number,
          spyWinRate: r.spy_win_rate as number,
        })),
        asked: all(asked, byCode).map((r) => ({
          name: r.name as string,
          timesAsked: r.times_asked as number,
          share: r.share as number,
        })),
      };
    },
  };
}
