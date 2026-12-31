// The statistics page of a company for "Кто из нас?", counted by SQLite over the tables of migration 9.
// The conventions are those of queries.ts; explained step by step, in Russian, in docs/STATS-SQL.md.
import { MIN_SAMPLE, type WhoCompanyStats, type WhoTitle } from '@party/shared';
import type { Database } from '../db/database.js';

export interface WhoStatsQueries {
  /** Everything the statistics page shows. `minSample`: MIN_SAMPLE unless a test says otherwise. */
  companyStats(code: string, minSample?: number): WhoCompanyStats;
}

export function createWhoStatsQueries(db: Database): WhoStatsQueries {
  // 7. All the trips, those cut short too.
  const totals = db.prepare('SELECT count(*) AS trips FROM who_trips WHERE company_code = :code');

  // 8. Players: how many trips and how many titles. count(tp.title) skips NULL: a trip without a title.
  const players = db.prepare(`
    SELECT p.id,
           p.name,
           count(*)         AS trips,
           count(tp.title)  AS titles
    FROM who_trip_players AS tp
    JOIN who_trips AS t       ON t.id = tp.trip_id
    JOIN company_players AS p ON p.id = tp.player_id
    WHERE t.company_code = :code
    GROUP BY p.id
    ORDER BY titles DESC, trips DESC, p.name
  `);

  // 9. The titles of each player: one group per pair (player, title).
  const titles = db.prepare(`
    SELECT tp.player_id,
           tp.title,
           count(*) AS times
    FROM who_trip_players AS tp
    JOIN who_trips AS t ON t.id = tp.trip_id
    WHERE t.company_code = :code
      AND tp.title IS NOT NULL
    GROUP BY tp.player_id, tp.title
    ORDER BY times DESC, tp.title
  `);

  // 10. Who knows whom: one group per pair (who guesses, about whom); company_players is joined twice,
  //     once for each of the two names. "Аня about Боря" and "Боря about Аня" are two pairs.
  const knowing = db.prepare(`
    SELECT a.name                                  AS name,
           b.name                                  AS about,
           sum(g.guesses)                          AS guesses,
           sum(g.guessed)                          AS guessed,
           1.0 * sum(g.guessed) / sum(g.guesses)   AS accuracy
    FROM who_guesses AS g
    JOIN who_trips AS t       ON t.id = g.trip_id
    JOIN company_players AS a ON a.id = g.guesser_id
    JOIN company_players AS b ON b.id = g.about_id
    WHERE t.company_code = :code
    GROUP BY g.guesser_id, g.about_id
    HAVING sum(g.guesses) >= :min
    ORDER BY accuracy DESC, guesses DESC, a.name, b.name
  `);

  return {
    companyStats(code, minSample = MIN_SAMPLE) {
      const { trips } = totals.get({ code }) as { trips: number };
      const given = titles.all({ code }) as { player_id: number; title: WhoTitle; times: number }[];
      const rows = players.all({ code }) as { id: number; name: string; trips: number }[];
      return {
        trips,
        players: rows.map(({ id, name, trips }) => ({
          name,
          trips,
          titles: given.filter((row) => row.player_id === id).map(({ title, times }) => ({ title, times })),
        })),
        knowing: (knowing.all({ code, min: minSample }) as WhoCompanyStats['knowing']).map((row) => ({ ...row })),
      };
    },
  };
}
