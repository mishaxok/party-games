import { describe, expect, it } from 'vitest';
import type { WhoSettings, WhoTableRow } from '@party/shared';
import type { LineEvent } from './content.js';
import { endHappenings, heroHappenings, jokerHappenings, lineFor, lobbyLine, tableHappenings, voteHappenings } from './narrator.js';
import { content, Table } from './table.fixture.js';

const nameOf = (id: string) => id.toUpperCase();
const { lines } = content;
const row = (playerId: string, place: number, before: number | null, points = 100): WhoTableRow => ({
  playerId, name: playerId.toUpperCase(), place, before, points, gained: 0,
});

describe('what is worth a line', () => {
  it('votes: all for one, everybody for another, one for themselves', () => {
    expect(voteHappenings({ a: 'b', b: 'b', c: 'b' }, nameOf, true)).toEqual([{ event: 'vote_unanimous', name: 'B' }]);
    expect(voteHappenings({ a: 'b', b: 'c', c: 'a' }, nameOf, false)).toEqual([{ event: 'vote_split', name: null }]);
    expect(voteHappenings({ a: 'a', b: 'c', c: 'c' }, nameOf, false)).toEqual([]); // two of them
    expect(voteHappenings({ a: 'a', b: 'c', c: 'b', d: 'b' }, nameOf, false)).toEqual([{ event: 'vote_self', name: 'A' }]);
    expect(voteHappenings({ a: 'a', b: 'c', c: 'b', d: 'b' }, nameOf, true)).toEqual([]);
    expect(voteHappenings({ a: 'b', b: 'b' }, () => 'B', true)).toEqual([]); // two say nothing about the company
  });
  it('a hero: all right, none right, silence between', () => {
    expect(heroHappenings(0, 3, 'A')).toEqual([{ event: 'hero_none_right', name: 'A' }]);
    expect(heroHappenings(3, 3, 'A')).toEqual([{ event: 'hero_all_right', name: 'A' }]);
    for (const [right, guesses] of [[1, 3], [0, 1], [1, 1], [0, 0]] as const) expect(heroHappenings(right, guesses, 'A')).toEqual([]);
  });
  it('jokers: lost only at zero, a name only for the one who has won', () => {
    expect(jokerHappenings({ a: 200, b: 0 }, ['a', 'b'], nameOf)).toEqual([{ event: 'joker_lost', name: null }, { event: 'joker_win', name: 'A' }]);
    expect(jokerHappenings({ a: 200, b: 100 }, ['a', 'b'], nameOf)).toEqual([{ event: 'joker_win', name: null }]);
    expect(jokerHappenings({ a: 200 }, [], nameOf)).toEqual([]);
  });
  it('the table: a new leader if alone, the last place once and alone', () => {
    expect(tableHappenings([row('a', 1, null), row('b', 2, null)], false)).toEqual([]);
    expect(tableHappenings([row('a', 1, 2), row('b', 2, 1)], false)).toEqual([{ event: 'new_leader', name: 'A' }]);
    expect(tableHappenings([row('a', 1, 2), row('b', 1, 1), row('c', 3, 3)], false)).toEqual([{ event: 'last_place', name: 'C' }]);
    expect(tableHappenings([row('a', 1, 1), row('b', 2, 2)], true)).toEqual([]);
    expect(tableHappenings([row('a', 1, 1), row('b', 2, 2), row('c', 2, 3)], false)).toEqual([]);
  });
  it('the end: "only one first place" only if there is one', () => {
    expect(endHappenings([row('a', 1, 1), row('b', 2, 2)])[0]!.name).toBe('A');
    expect(endHappenings([row('a', 1, 1), row('b', 1, 2)])[0]!.name).toBeNull();
    expect(endHappenings([row('a', 1, 1, 0)])[0]!.name).toBeNull();
  });
});

describe('the line', () => {
  it('without a name only from those that need none; never one that was said; then the next event', () => {
    const [plain] = lines.joker_win.filter((line) => !line.includes('{name}'));
    for (const chance of [0, 0.5, 0.99]) {
      expect(lineFor(lines, [{ event: 'joker_win', name: null }], [], () => chance)!.text).toBe(plain);
    }
    const happenings = [{ event: 'joker_win' as LineEvent, name: null }, { event: 'timeout' as LineEvent, name: null }];
    expect(lines.timeout).toContain(lineFor(lines, happenings, [plain!], () => 0)!.text);
    expect(lineFor(lines, happenings, [plain!, ...lines.timeout], () => 0)).toBeNull();
  });
  it('puts the name in as it is, whatever is in it', () => {
    const said = lines.joker_win.filter((line) => !line.includes('{name}'));
    expect(lineFor(lines, [{ event: 'joker_win', name: '$& {name}' }], said, () => 0)!.text).toContain('$& {name}');
  });
  it('in the lobby: "more people are needed" is not said to those who are enough', () => {
    const enough = [3, 4, 9, 10].map((n) => lobbyLine(lines, n));
    expect(new Set(enough)).toEqual(new Set([lines.lobby[0]]));
    expect(lobbyLine(lines, 1)).not.toBe(lobbyLine(lines, 2));
  });
});

function onCard(settings: Partial<WhoSettings> = {}, type: 'vote' | 'hero' = 'vote', players = 4): Table {
  const table = new Table(players, { length: 'short', ...settings });
  table.start();
  table.playUntil((trip) => trip.step.kind === 'choice');
  if (type === 'hero') table.toCard('hero');
  return table;
}
const lineOf = (table: Table) => table.view().game.line;
const filled = (event: LineEvent, name = '') => lines[event].map((line) => line.replaceAll('{name}', name));

describe('on a trip', () => {
  it('silent while they answer, speaks on the reveal, silent again after it', () => {
    const table = onCard();
    table.answer('p1', 'p2');
    expect(lineOf(table)).toBeNull();
    for (const id of ['p2', 'p3', 'p4']) table.answer(id, 'p2');
    expect(filled('vote_unanimous', 'P2')).toContain(lineOf(table));
    expect(table.view('p4').game.line).toBe(lineOf(table)); // the same for everybody
    table.next();
    expect(lineOf(table)).toBeNull();
  });

  it('nothing special: silence', () => {
    const table = onCard();
    for (const [id, named] of [['p1', 'p2'], ['p2', 'p1'], ['p3', 'p1'], ['p4', 'p2']] as const) table.answer(id, named);
    expect(table.trip.step.kind).toBe('reveal');
    expect(lineOf(table)).toBeNull();
  });

  it('one player is still thinking: after ten seconds, once a stop, and then nothing on the reveal', () => {
    const table = onCard();
    table.wait(9_000);
    for (const id of ['p1', 'p2', 'p3']) table.answer(id, 'p2');
    expect(lineOf(table)).toBeNull(); // too early to hurry anybody
    table.answer('p4', 'p2');
    table.next();

    table.wait(11_000);
    table.answer('p1', 'p2');
    table.answer('p2', 'p2');
    expect(lineOf(table)).toBeNull();
    table.answer('p3', 'p2');
    expect(lines.waiting).toContain(lineOf(table));
    table.answer('p4', 'p2');
    expect(table.trip.step.kind).toBe('reveal');
    expect(lineOf(table)).toBeNull();
    table.next();

    table.wait(11_000);
    for (const id of ['p1', 'p2', 'p3']) table.answer(id, 'p2');
    expect(lineOf(table)).toBeNull();
  });

  it('time over: a line if somebody has said nothing', () => {
    const table = onCard();
    for (const [id, named] of [['p1', 'p2'], ['p2', 'p1']] as const) table.answer(id, named);
    table.wait(60_000);
    expect(table.trip.step.kind).toBe('reveal');
    expect(lines.timeout).toContain(lineOf(table));
  });

  it('anonymous: silent about jokers and about a vote for oneself', () => {
    const play = (anonymous: boolean) => {
      const table = onCard({ anonymous });
      table.answer('p1', 'p1', undefined, true);
      for (const [id, named] of [['p2', 'p3'], ['p3', 'p2'], ['p4', 'p2']] as const) table.answer(id, named);
      return lineOf(table);
    };
    expect(play(true)).toBeNull();
    expect(filled('vote_self', 'P1')).toContain(play(false));
  });

  it('a hero nobody has guessed; at the end a line too', () => {
    const table = onCard({}, 'hero');
    const { heroId } = table.trip.current!;
    for (const id of table.ids) table.answer(id, id === heroId ? 0 : 1);
    expect(filled('hero_none_right', heroId!.toUpperCase())).toContain(lineOf(table));
    table.finish();
    const { table: rows } = table.view().game.results!;
    expect(filled('game_end', rows[0]!.name)).toContain(lineOf(table));
  });
});
