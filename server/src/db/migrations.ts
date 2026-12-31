/**
 * The database schema, step by step. The schema changes ONLY by adding a new
 * migration at the end of this list: never edit or reorder one that has shipped,
 * because servers that already ran it will not run it again.
 *
 * `version` must go 1, 2, 3… without gaps; the database remembers the last one
 * it applied (PRAGMA user_version).
 *
 * Migrations only ADD (tables, columns, indexes): then an older image still works
 * with a newer database, and a rollback (scripts/deploy.sh) is safe.
 */
export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'meta',
    // A tiny first table: when this database was created.
    sql: `
      CREATE TABLE meta (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
      ) STRICT;
      INSERT INTO meta (key, value) VALUES ('created_at', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));
    `,
  },
  {
    version: 2,
    name: 'packs',
    // Players' own packs (built-in ones live in content/packs). Whole packs are read and written
    // at once, so the items are one JSON column, checked by the shared schema before saving.
    // No owner table: the owner is whoever holds the token; only its SHA-256 is stored.
    sql: `
      CREATE TABLE packs (
        id               TEXT PRIMARY KEY,
        owner_token_hash TEXT NOT NULL,
        type             TEXT NOT NULL CHECK (type IN ('locations', 'words')),
        title            TEXT NOT NULL,
        lang             TEXT NOT NULL,
        items            TEXT NOT NULL CHECK (json_valid(items)),
        created_at       TEXT NOT NULL,
        updated_at       TEXT NOT NULL
      ) STRICT;
      CREATE INDEX packs_by_owner ON packs (owner_token_hash, created_at);
    `,
  },
  {
    version: 3,
    name: 'companies',
    // A company is a pinned room of "Spy": its code is permanent, so friends always come back to
    // it (and later its rounds are counted). The room itself lives in memory while someone is in it.
    // The owner is whoever holds the token; only its SHA-256 is stored, as for packs.
    sql: `
      CREATE TABLE companies (
        code             TEXT PRIMARY KEY,
        name             TEXT NOT NULL,
        owner_token_hash TEXT NOT NULL,
        created_at       TEXT NOT NULL
      ) STRICT;
      CREATE INDEX companies_by_owner ON companies (owner_token_hash, created_at);
    `,
  },
  {
    version: 4,
    name: 'round statistics',
    // Finished rounds of companies, for their statistics page (SPEC 4). Rounds of ordinary rooms
    // and aborted rounds are not kept. Every table hangs off companies ON DELETE CASCADE:
    // deleting a company deletes all of it (test "the real schema" in companies/store.test.ts).
    //
    // A player of a company is a name, case ignored (playerKey in stats/players.ts): "Миша"
    // today and "миша" next week are the same player. Player ids of rooms live one session only.
    sql: `
      CREATE TABLE company_players (
        id           INTEGER PRIMARY KEY,
        company_code TEXT NOT NULL REFERENCES companies (code) ON DELETE CASCADE,
        name         TEXT NOT NULL, -- as last written
        name_key     TEXT NOT NULL, -- playerKey(name): who this is
        UNIQUE (company_code, name_key)
      ) STRICT;

      CREATE TABLE rounds (
        id           INTEGER PRIMARY KEY,
        company_code TEXT NOT NULL REFERENCES companies (code) ON DELETE CASCADE,
        mode         TEXT NOT NULL CHECK (mode IN ('locations', 'words')),
        difficulty   TEXT NOT NULL CHECK (difficulty IN ('easy', 'normal', 'hard')),
        online       INTEGER NOT NULL CHECK (online IN (0, 1)),
        item         TEXT NOT NULL, -- the location, or the word
        category     TEXT NOT NULL, -- its ## category, or its pack's title
        spy_id       INTEGER NOT NULL REFERENCES company_players (id) ON DELETE CASCADE,
        started_at   TEXT NOT NULL, -- ISO 8601, UTC
        ended_at     TEXT NOT NULL,
        duration_ms  INTEGER NOT NULL CHECK (duration_ms >= 0), -- how long it really took
        winner       TEXT NOT NULL CHECK (winner IN ('spy', 'civilians')),
        outcome      TEXT NOT NULL CHECK (outcome IN
                       ('spy-caught', 'wrong-accusation', 'spy-guessed', 'spy-missed', 'no-decision')),
        spy_guess    TEXT, -- what the spy named; NULL if the spy didn't guess
        CHECK ((spy_guess IS NOT NULL) = (outcome IN ('spy-guessed', 'spy-missed')))
      ) STRICT;
      CREATE INDEX rounds_by_company ON rounds (company_code, ended_at);

      -- The packs the round was dealt from. Titles are copied: a pack may change or go later.
      CREATE TABLE round_packs (
        round_id INTEGER NOT NULL REFERENCES rounds (id) ON DELETE CASCADE,
        pack_id  TEXT NOT NULL,
        title    TEXT NOT NULL,
        PRIMARY KEY (round_id, pack_id)
      ) STRICT;

      -- Everyone who played the round, the spy too. Role: a civilian's role in the location
      -- (NULL for the spy and in words mode).
      CREATE TABLE round_players (
        round_id  INTEGER NOT NULL REFERENCES rounds (id) ON DELETE CASCADE,
        player_id INTEGER NOT NULL REFERENCES company_players (id) ON DELETE CASCADE,
        role      TEXT,
        PRIMARY KEY (round_id, player_id)
      ) STRICT;
      CREATE INDEX round_players_by_player ON round_players (player_id);

      -- Final votes: who stood against whom when the round ended. No row: didn't vote.
      CREATE TABLE votes (
        round_id   INTEGER NOT NULL REFERENCES rounds (id) ON DELETE CASCADE,
        voter_id   INTEGER NOT NULL REFERENCES company_players (id) ON DELETE CASCADE,
        suspect_id INTEGER NOT NULL REFERENCES company_players (id) ON DELETE CASCADE,
        PRIMARY KEY (round_id, voter_id),
        CHECK (voter_id <> suspect_id)
      ) STRICT;
      CREATE INDEX votes_by_suspect ON votes (suspect_id);

      -- Who asked whom, in order. No texts: online questions and answers are never stored.
      CREATE TABLE turns (
        round_id  INTEGER NOT NULL REFERENCES rounds (id) ON DELETE CASCADE,
        seq       INTEGER NOT NULL, -- 1, 2, 3… within the round
        asker_id  INTEGER NOT NULL REFERENCES company_players (id) ON DELETE CASCADE,
        target_id INTEGER NOT NULL REFERENCES company_players (id) ON DELETE CASCADE,
        at_ms     INTEGER NOT NULL CHECK (at_ms >= 0), -- since the round started
        PRIMARY KEY (round_id, seq),
        CHECK (asker_id <> target_id)
      ) STRICT;
      CREATE INDEX turns_by_target ON turns (target_id);
    `,
  },
  {
    version: 5,
    name: 'company room settings',
    // The settings of a company's room (mode, difficulty, round length, chosen sets) as JSON,
    // written on every change: the room opens with them again after everyone has left.
    // NULL: not written yet (companies pinned before this migration). Read as untrusted input
    // (restoreSettings in games/spy/settings.ts). In the company's row, so it goes with the company.
    sql: `
      ALTER TABLE companies ADD COLUMN settings TEXT;
    `,
  },
  {
    version: 6,
    name: 'pack share codes',
    // The short code friends copy a pack by. NULL: not shared (every pack before this migration).
    // In the pack's row, so a deleted pack's code stops working with it.
    sql: `
      ALTER TABLE packs ADD COLUMN share_code TEXT;
      CREATE UNIQUE INDEX packs_by_share_code ON packs (share_code) WHERE share_code IS NOT NULL;
    `,
  },
  {
    version: 7,
    name: 'games of companies',
    // A company plays any game: its room opens with the last one, and every game has settings of its own.
    // Those of "Spy" stay in companies.settings: an older image reads them there after a rollback.
    // last_game NULL: not written yet (companies pinned before this migration), and that was "Spy".
    sql: `
      ALTER TABLE companies ADD COLUMN last_game TEXT;
      CREATE TABLE company_games (
        company_code TEXT NOT NULL REFERENCES companies (code) ON DELETE CASCADE,
        game         TEXT NOT NULL, -- its id (GAMES in shared/src/games.ts)
        settings     TEXT NOT NULL, -- JSON, read as untrusted input
        PRIMARY KEY (company_code, game)
      ) STRICT;
    `,
  },
  {
    version: 8,
    name: 'packs of questions',
    // Packs for "Кто из нас?". Not in "packs": its CHECK allows only the packs of "Spy", and an older
    // image, which reads whatever is there, must not meet packs it doesn't know after a rollback.
    // The same columns, so that the same code reads and writes both (packs/store.ts).
    sql: `
      CREATE TABLE question_packs (
        id               TEXT PRIMARY KEY,
        owner_token_hash TEXT NOT NULL,
        type             TEXT NOT NULL CHECK (type = 'questions'),
        title            TEXT NOT NULL,
        lang             TEXT NOT NULL,
        items            TEXT NOT NULL CHECK (json_valid(items)),
        created_at       TEXT NOT NULL,
        updated_at       TEXT NOT NULL,
        share_code       TEXT
      ) STRICT;
      CREATE INDEX question_packs_by_owner ON question_packs (owner_token_hash, created_at);
      CREATE UNIQUE INDEX question_packs_by_share_code ON question_packs (share_code) WHERE share_code IS NOT NULL;
    `,
  },
  {
    version: 9,
    name: 'trips of companies',
    // "Кто из нас?" of a company: what its room has shown (the same questions don't come again next week)
    // and its finished trips, for the statistics page. Names and numbers only: no questions, no answers.
    // The programs and the titles have no CHECK: there will be new ones, and a CHECK can't be changed later.
    sql: `
      ALTER TABLE company_games ADD COLUMN memory TEXT; -- JSON, read as untrusted input; NULL: nothing yet

      CREATE TABLE who_trips (
        id           INTEGER PRIMARY KEY,
        company_code TEXT NOT NULL REFERENCES companies (code) ON DELETE CASCADE,
        program      TEXT NOT NULL, -- WHO_PROGRAMS in shared/src/who.ts
        early        INTEGER NOT NULL CHECK (early IN (0, 1)), -- too few players were left to finish
        cards        INTEGER NOT NULL CHECK (cards > 0),
        ended_at     TEXT NOT NULL -- ISO 8601, UTC
      ) STRICT;
      CREATE INDEX who_trips_by_company ON who_trips (company_code, ended_at);

      -- Everyone who was there at the end. Title: WHO_TITLES; NULL: the trip gave none.
      CREATE TABLE who_trip_players (
        trip_id   INTEGER NOT NULL REFERENCES who_trips (id) ON DELETE CASCADE,
        player_id INTEGER NOT NULL REFERENCES company_players (id) ON DELETE CASCADE,
        title     TEXT,
        PRIMARY KEY (trip_id, player_id)
      ) STRICT;
      CREATE INDEX who_trip_players_by_player ON who_trip_players (player_id);

      -- How well one player knows another: guesses about them on the trip, and how many were right.
      -- Nothing from trips with secret votes.
      CREATE TABLE who_guesses (
        trip_id    INTEGER NOT NULL REFERENCES who_trips (id) ON DELETE CASCADE,
        guesser_id INTEGER NOT NULL REFERENCES company_players (id) ON DELETE CASCADE,
        about_id   INTEGER NOT NULL REFERENCES company_players (id) ON DELETE CASCADE,
        guesses    INTEGER NOT NULL CHECK (guesses > 0),
        guessed    INTEGER NOT NULL CHECK (guessed BETWEEN 0 AND guesses),
        PRIMARY KEY (trip_id, guesser_id, about_id),
        CHECK (guesser_id <> about_id)
      ) STRICT;
      CREATE INDEX who_guesses_by_guesser ON who_guesses (guesser_id);
      CREATE INDEX who_guesses_by_about ON who_guesses (about_id);
    `,
  },
];
