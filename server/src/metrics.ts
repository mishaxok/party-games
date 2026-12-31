// Metrics for Prometheus, written by hand (no prom-client): a few counters in memory,
// rendered in the Prometheus text format on the internal port (internal.ts).
//
// Label values only ever come from the fixed lists below: no room codes, names or
// anything else a player typed. A value outside the lists is ignored, not counted.
// Counters start from zero after every restart; Prometheus' increase()/rate() handle that.
import { SPY_MODES, WHO_LENGTHS, WHO_PROGRAMS, type SpyMode, type WhoLength, type WhoProgram, type Winner } from '@party/shared';
import { CARD_MODULES } from './games/who/cards/index.js';
import type { TripCardType } from './games/who/plan.js';

const WINNERS = ['spy', 'civilians'] as const satisfies readonly Winner[];

/** Played to the last stop, or stopped because too few players were left. */
const TRIP_ENDS = ['full', 'early'] as const;
export type TripEnd = (typeof TRIP_ENDS)[number];

/** What can go wrong without stopping the server. */
export const ERROR_KINDS = ['round_not_saved', 'trip_not_saved', 'settings_not_saved', 'memory_not_saved', 'http_handler'] as const;
export type ErrorKind = (typeof ERROR_KINDS)[number];

/** What was refused because somebody asked for too much (guard.ts, packs/http.ts, photos/http.ts). */
export const BLOCK_KINDS = [
  'room_codes',
  'new_rooms',
  'new_companies',
  'api',
  'connections',
  'messages',
  'pack_codes',
  'pack_changes',
  'photos',
] as const;
export type BlockKind = (typeof BLOCK_KINDS)[number];

/** The numbers that are read at the moment of the scrape (see RoomStats in core/socket.ts). */
export interface Gauges {
  rooms: number;
  playersOnline: number;
  roundsInProgress: number;
}

export interface Metrics {
  roundStarted: (mode: SpyMode) => void;
  roundFinished: (mode: SpyMode, winner: Winner) => void;
  tripStarted: (length: WhoLength) => void;
  tripFinished: (length: WhoLength, end: TripEnd) => void;
  programStarted: (program: WhoProgram) => void;
  /** A card of a trip that has counted. */
  cardPlayed: (type: TripCardType) => void;
  error: (kind: ErrorKind) => void;
  blocked: (kind: BlockKind) => void;
  /** The whole /metrics page. */
  render: (gauges: Gauges) => string;
}

/** Text format 0.0.4: what Prometheus expects in the Content-Type of /metrics. */
export const METRICS_CONTENT_TYPE = 'text/plain; version=0.0.4; charset=utf-8';

/** `{mode="words",winner="spy"}` (or '' without labels). Values come from the fixed lists only. */
function labels(pairs: Record<string, string>): string {
  const inside = Object.entries(pairs)
    .map(([name, value]) => `${name}="${value}"`)
    .join(',');
  return inside ? `{${inside}}` : '';
}

/** A counter with every allowed label combination known in advance, all starting at 0. */
function createCounter(name: string, help: string, combinations: Record<string, string>[]) {
  const values = new Map(combinations.map((pairs) => [labels(pairs), 0]));
  return {
    inc(pairs: Record<string, string>): void {
      const key = labels(pairs);
      const value = values.get(key);
      // Unknown label values are dropped: that keeps anything unexpected out of the labels.
      if (value !== undefined) values.set(key, value + 1);
    },
    render(): string {
      const lines = [`# HELP ${name} ${help}`, `# TYPE ${name} counter`];
      for (const [key, value] of values) lines.push(`${name}${key} ${value}`);
      return lines.join('\n');
    },
  };
}

function gauge(name: string, help: string, value: number): string {
  return [`# HELP ${name} ${help}`, `# TYPE ${name} gauge`, `${name} ${value}`].join('\n');
}

export function createMetrics(): Metrics {
  const started = createCounter(
    'party_rounds_started_total',
    'Rounds of "Spy" started since the server started.',
    SPY_MODES.map((mode) => ({ mode })),
  );
  const finished = createCounter(
    'party_rounds_finished_total',
    'Rounds of "Spy" finished with a winner since the server started.',
    SPY_MODES.flatMap((mode) => WINNERS.map((winner) => ({ mode, winner }))),
  );
  const tripsStarted = createCounter(
    'party_trips_started_total',
    'Trips of "Who of us" started since the server started.',
    WHO_LENGTHS.map((length) => ({ length })),
  );
  const tripsFinished = createCounter(
    'party_trips_finished_total',
    'Trips of "Who of us" that got to the results, by how they ended.',
    WHO_LENGTHS.flatMap((length) => TRIP_ENDS.map((end) => ({ length, end }))),
  );
  const programs = createCounter(
    'party_who_programs_started_total',
    'Games of "Who of us" started since the server started, by programme; a trip is one of them.',
    WHO_PROGRAMS.map((program) => ({ program })),
  );
  const cards = createCounter(
    'party_cards_played_total',
    'Cards played on trips, by type; cancelled ones do not count.',
    Object.keys(CARD_MODULES).map((type) => ({ type })),
  );
  const errors = createCounter(
    'party_errors_total',
    'Errors that did not stop the server, by kind.',
    ERROR_KINDS.map((kind) => ({ kind })),
  );
  const blocked = createCounter(
    'party_blocked_total',
    'Requests refused by the limits, by kind.',
    BLOCK_KINDS.map((kind) => ({ kind })),
  );

  return {
    roundStarted: (mode) => started.inc({ mode }),
    roundFinished: (mode, winner) => finished.inc({ mode, winner }),
    tripStarted: (length) => tripsStarted.inc({ length }),
    tripFinished: (length, end) => tripsFinished.inc({ length, end }),
    programStarted: (program) => programs.inc({ program }),
    cardPlayed: (type) => cards.inc({ type }),
    error: (kind) => errors.inc({ kind }),
    blocked: (kind) => blocked.inc({ kind }),
    render: (gauges) =>
      [
        gauge('party_rooms', 'Rooms that exist right now.', gauges.rooms),
        gauge('party_players_online', 'Players with a live connection right now.', gauges.playersOnline),
        gauge('party_rounds_in_progress', 'Rounds being played right now.', gauges.roundsInProgress),
        started.render(),
        finished.render(),
        tripsStarted.render(),
        tripsFinished.render(),
        programs.render(),
        cards.render(),
        errors.render(),
        blocked.render(),
      ].join('\n') + '\n',
  };
}
