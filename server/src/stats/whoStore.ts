// Writing the trips of "Кто из нас?" of companies (tables of migration 9).
import { transaction, type Database } from '../db/database.js';
import type { TripRecord } from '../games/who/record.js';
import { companyPlayers } from './players.js';

export interface TripStore {
  /** Writes the trip in one transaction: all of it, or (on any error) nothing. Returns its id. */
  saveTrip(record: TripRecord): number;
}

export function createTripStore(db: Database): TripStore {
  const playersOf = companyPlayers(db);
  const insertTrip = db.prepare(
    'INSERT INTO who_trips (company_code, program, early, cards, ended_at) VALUES (?, ?, ?, ?, ?) RETURNING id',
  );
  const insertPlayer = db.prepare('INSERT INTO who_trip_players (trip_id, player_id, title) VALUES (?, ?, ?)');
  const insertGuesses = db.prepare(
    'INSERT INTO who_guesses (trip_id, guesser_id, about_id, guesses, guessed) VALUES (?, ?, ?, ?, ?)',
  );

  return {
    saveTrip({ companyCode, program, early, cards, endedAt, players, guesses }) {
      return transaction(db, () => {
        const idOf = playersOf(companyCode);
        const { id } = insertTrip.get(companyCode, program, early ? 1 : 0, cards, endedAt) as { id: number };
        for (const { name, title } of players) insertPlayer.run(id, idOf(name), title);
        for (const pair of guesses) insertGuesses.run(id, idOf(pair.guesserName), idOf(pair.aboutName), pair.guesses, pair.guessed);
        return id;
      });
    },
  };
}
