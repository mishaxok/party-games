import { describe, expect, it } from 'vitest';
import { BLOCK_KINDS, createMetrics, type ErrorKind } from './metrics.js';

const idle = { rooms: 0, playersOnline: 0, roundsInProgress: 0 };

/** `name{labels} value` lines only, without the # HELP / # TYPE comments. */
const samples = (text: string) => text.split('\n').filter((line) => line && !line.startsWith('#'));

describe('metrics', () => {
  it('renders every metric with all label combinations at zero', () => {
    expect(samples(createMetrics().render(idle))).toEqual([
      'party_rooms 0',
      'party_players_online 0',
      'party_rounds_in_progress 0',
      'party_rounds_started_total{mode="locations"} 0',
      'party_rounds_started_total{mode="words"} 0',
      'party_rounds_finished_total{mode="locations",winner="spy"} 0',
      'party_rounds_finished_total{mode="locations",winner="civilians"} 0',
      'party_rounds_finished_total{mode="words",winner="spy"} 0',
      'party_rounds_finished_total{mode="words",winner="civilians"} 0',
      ...['short', 'normal', 'long'].map((length) => `party_trips_started_total{length="${length}"} 0`),
      ...['short', 'normal', 'long'].flatMap((length) => ['full', 'early'].map((end) => `party_trips_finished_total{length="${length}",end="${end}"} 0`)),
      'party_who_programs_started_total{program="trip"} 0',
      'party_who_programs_started_total{program="jokes"} 0',
      'party_who_programs_started_total{program="lies"} 0',
      'party_who_programs_started_total{program="aboutUs"} 0',
      'party_who_programs_started_total{program="sync"} 0',
      'party_cards_played_total{type="vote"} 0',
      'party_cards_played_total{type="hero"} 0',
      'party_cards_played_total{type="quip"} 0',
      'party_cards_played_total{type="truthHero"} 0',
      'party_cards_played_total{type="truthWorld"} 0',
      'party_cards_played_total{type="twoTruths"} 0',
      'party_cards_played_total{type="aboutUs"} 0',
      'party_cards_played_total{type="whose"} 0',
      'party_cards_played_total{type="sync"} 0',
      'party_cards_played_total{type="remix"} 0',
      'party_cards_played_total{type="context"} 0',
      'party_cards_played_total{type="mimic"} 0',
      'party_cards_played_total{type="doodle"} 0',
      'party_cards_played_total{type="warp"} 0',
      'party_cards_played_total{type="passItOn"} 0',
      'party_errors_total{kind="round_not_saved"} 0',
      'party_errors_total{kind="trip_not_saved"} 0',
      'party_errors_total{kind="settings_not_saved"} 0',
      'party_errors_total{kind="memory_not_saved"} 0',
      'party_errors_total{kind="http_handler"} 0',
      ...BLOCK_KINDS.map((kind) => `party_blocked_total{kind="${kind}"} 0`),
    ]);
  });

  it('follows the Prometheus text format: HELP and TYPE before each metric, newline at the end', () => {
    const text = createMetrics().render(idle);
    expect(text.endsWith('\n')).toBe(true);
    expect(text).toContain('# HELP party_rooms Rooms that exist right now.\n# TYPE party_rooms gauge\nparty_rooms 0\n');
    expect(text).toContain('# TYPE party_rounds_started_total counter\n');
  });

  it('shows the gauges it is given and counts rounds and errors', () => {
    const metrics = createMetrics();
    metrics.roundStarted('words');
    metrics.roundStarted('words');
    metrics.roundFinished('words', 'civilians');
    metrics.error('http_handler');

    const lines = samples(metrics.render({ rooms: 2, playersOnline: 7, roundsInProgress: 1 }));
    expect(lines).toContain('party_rooms 2');
    expect(lines).toContain('party_players_online 7');
    expect(lines).toContain('party_rounds_in_progress 1');
    expect(lines).toContain('party_rounds_started_total{mode="words"} 2');
    expect(lines).toContain('party_rounds_started_total{mode="locations"} 0');
    expect(lines).toContain('party_rounds_finished_total{mode="words",winner="civilians"} 1');
    expect(lines).toContain('party_errors_total{kind="http_handler"} 1');
  });

  it('ignores label values outside the fixed lists', () => {
    const metrics = createMetrics();
    const before = metrics.render(idle);
    // Types forbid it; at runtime anything unexpected must still stay out of the labels.
    metrics.roundStarted('ABCD' as 'words');
    metrics.roundFinished('words', 'Аня' as 'spy');
    metrics.error('<script>' as ErrorKind);
    expect(metrics.render(idle)).toBe(before);
  });
});
