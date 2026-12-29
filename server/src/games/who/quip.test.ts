import { describe, expect, it } from 'vitest';
import type { WhoQuipCard, WhoSettings } from '@party/shared';
import { battleOf, battlePoints, knockoutOf, mayVoteFor, pairUp, votersOf } from './battles.js';
import type { QuipData } from './cards/quip.js';
import { content, seeded, Table } from './table.fixture.js';

const battle = (...jokes: string[]) => {
  const authors = jokes.map((_, i) => 'abc'[i]!);
  return battleOf({ text: '', authors }, Object.fromEntries(jokes.map((joke, i) => [authors[i]!, joke])))!;
};

describe('who is against whom', () => {
  it.each([[3, [3]], [4, [2, 2]], [5, [2, 3]], [6, [2, 2, 2]], [7, [2, 2, 3]], [10, [2, 2, 2, 2, 2]]])('%i players: %j', (players, sizes) => {
    const ids = Array.from({ length: players }, (_, i) => `p${i}`);
    for (let seed = 1; seed <= 20; seed++) {
      const groups = pairUp(ids, seeded(seed));
      expect(groups.map((group) => group.length)).toEqual(sizes);
      expect(groups.flat().sort()).toEqual([...ids].sort());
    }
  });

  it('those who have no joke in the battle vote; if there is nobody else, the authors, never for themselves', () => {
    expect(votersOf(battle('x', 'y'), ['a', 'b', 'c', 'd'])).toEqual(['c', 'd']);
    const three = battle('x', 'y', 'z');
    expect(votersOf(three, ['a', 'b', 'c'])).toEqual(['a', 'b', 'c']);
    expect(mayVoteFor(three, 'a', 0)).toBe(false);
    expect(mayVoteFor(three, 'a', 1)).toBe(true);
    for (const bad of [-1, 3, 0.5, NaN, '1', null, undefined, {}, '__proto__']) expect(mayVoteFor(three, 'd', bad)).toBe(false);
  });
});

describe('points of a battle', () => {
  it('are a share of the votes, and a knockout brings more if there were enough of them', () => {
    expect(battlePoints(battle('x', 'y'), { c: 0, d: 1 })).toEqual({ a: 750, b: 750 });
    expect(battlePoints(battle('x', 'y'), { c: 0, d: 0, e: 1 })).toEqual({ a: 1000, b: 500 });
    expect(battlePoints(battle('x', 'y'), { c: 1, d: 1 })).toEqual({ a: 0, b: 1500 });
    expect(battlePoints(battle('x', 'y'), { c: 1, d: 1, e: 1 })).toEqual({ a: 0, b: 1750 });
    expect(battlePoints(battle('x', 'y'), {})).toEqual({ a: 0, b: 0 });
  });
  it('of three bring the same on average', () => {
    expect(battlePoints(battle('x', 'y', 'z'), { a: 1, b: 2, c: 0 })).toEqual({ a: 750, b: 750, c: 750 });
    expect(knockoutOf(battle('x', 'y', 'z'), { a: 1, b: 2, c: 1 })).toBeNull();
  });
  it('nobody to beat: half; the same jokes: nothing, but the third one is not to blame', () => {
    expect(battlePoints(battle('x', ''), {})).toEqual({ a: 750 });
    expect(battlePoints(battle('Кот!', 'кот'), {})).toEqual({ a: 0, b: 0 });
    expect(battlePoints(battle('кот', 'кит', 'кот'), {})).toEqual({ a: 0, b: 750, c: 0 });
    expect(battlePoints(battle('котик', 'котяк'), { c: 0 })).toEqual({ a: 1500, b: 0 }); // one letter is a joke
  });
});

function writing(players = 4, settings: Partial<WhoSettings> = {}, seed = 1): Table {
  const table = new Table(players, { length: 'short', whose: false, final: false, ...settings }, seed);
  table.start();
  table.toCard('quip');
  return table;
}
const card = (table: Table, id: string | null = 'p1') => table.view(id).game.trip!.card as WhoQuipCard;
const data = (table: Table) => table.trip.current!.data as QuipData;
const authors = (table: Table) => data(table).battles[data(table).at]!.jokes.map(({ authorId }) => authorId);

describe('the jokes on a trip', () => {
  it('two have the same task, and nobody is told with whom', () => {
    const table = writing();
    const texts = table.ids.map((id) => card(table, id).text);
    expect(new Set(texts).size).toBe(2);
    for (const text of texts) expect(texts.filter((other) => other === text)).toHaveLength(2);
    expect(card(table)).toMatchObject({ joker: null, swapUntil: null, battle: null, entry: { texts: [''], maxLength: 60 } });
    expect(card(table, null)).toMatchObject({ text: '', entry: null });
    expect(JSON.stringify(table.view('p1'))).not.toMatch(/authors|authorId|tasks/);
    expect(table.swap('p1')).toBe('SWAP_OVER');
    expect(table.send('p1', { type: 'answer', step: table.trip.step.id, answer: ['x'], joker: true })).toBe('NO_JOKER');
  });

  it('writing, then each battle with its votes and its reveal, then the table', () => {
    const table = writing(5);
    expect(table.view().game.trip!.step.durationMs).toBe(60_000);
    table.answerAll();
    expect(card(table).battle).toMatchObject({ number: 1, total: 2 });
    expect(table.view().game.trip!.step).toMatchObject({ kind: 'choice', durationMs: 20_000 });
    expect(card(table).answered.total).toBe(3);
    table.wait(20_000);
    expect(table.trip.step.kind).toBe('reveal');
    expect(table.next()).toBe('ok');
    expect(card(table).battle).toMatchObject({ number: 2, total: 2 });
    expect(card(table).battle!.jokes).toHaveLength(3);
    expect(card(table).answered.total).toBe(2);
    table.answerAll();
    expect(table.next()).toBe('ok');
    expect(table.trip.step.kind).toBe('table');
    expect(table.trip.cardsPlayed).toBe(11);
  });

  it('until the votes are over nobody gets the authors; the authors see the votes come in', () => {
    const table = writing();
    table.answerAll();
    const [a, b] = authors(table);
    const [v, w] = table.ids.filter((id) => !authors(table).includes(id));
    expect(table.answer(a!, 1)).toBe('INVALID_ANSWER');
    expect(table.answer(v!, 0)).toBe('ok');
    expect(card(table, a).battle).toMatchObject({ own: 0, canVote: false, counts: [1, 0], outcome: null });
    expect(card(table, w).battle).toMatchObject({ own: null, canVote: true, counts: null, outcome: null });
    expect(card(table, null).battle).toMatchObject({ own: null, canVote: false, counts: null, outcome: null });
    expect(JSON.stringify(card(table, w))).not.toContain(`"${a}"`);
    table.answer(w!, 0);
    expect(card(table, w)).toMatchObject({
      battle: { counts: [2, 0], outcome: { authors: [a, b], same: [false, false], voted: true, knockout: null, votes: { [v!]: 0, [w!]: 0 } } },
      points: { [a!]: 3000, [b!]: 0 }, // the last stop counts double
    });
  });

  it('anonymous votes: how many, never who', () => {
    const table = writing(4, { anonymous: true });
    table.answerAll();
    table.answerAll();
    expect(card(table).battle).toMatchObject({ outcome: { votes: null, voted: true } });
    expect(card(table).battle!.counts!.reduce((sum, n) => sum + n)).toBe(2);
  });

  it('three players: one battle, everybody votes, not for themselves', () => {
    const table = writing(3);
    table.answerAll();
    for (const id of table.ids) {
      const { own, canVote, counts } = card(table, id).battle!;
      expect({ canVote, counts }).toEqual({ canVote: true, counts: null });
      expect(table.answer(id, own!)).toBe('INVALID_ANSWER');
    }
    table.answerAll();
    expect(table.trip.step.kind).toBe('reveal');
  });

  it('the rival has written nothing: no votes, half of the points; nobody has: no battle', () => {
    const table = writing();
    const [first] = data(table).tasks;
    table.answer(first!.authors[0]!, ['шутка']);
    table.wait(60_000);
    expect(table.trip.step.kind).toBe('reveal');
    expect(card(table).battle).toMatchObject({ number: 1, total: 1, jokes: ['шутка'], outcome: { voted: false, authors: [first!.authors[0]] } });
    expect(card(table).points).toEqual({ [first!.authors[0]!]: 1500 });
    table.next();
    expect(table.trip.step.kind).toBe('table');

    const silent = writing();
    silent.wait(60_000);
    expect(silent.trip.step.kind).toBe('reveal');
    expect(card(silent)).toMatchObject({ battle: null, points: {} });
    silent.next();
    expect(silent.trip.step.kind).toBe('table');
  });

  it('the draft of a joke counts when the time is over', () => {
    const table = writing();
    for (const id of table.ids) table.send(id, { type: 'draft', step: table.trip.step.id, texts: [`draft of ${id}`] });
    table.wait(60_000);
    expect(card(table).battle!.jokes.every((joke) => joke.startsWith('draft of'))).toBe(true);
  });

  it('the author has left: the joke stays; a voter has left: nobody waits for them', () => {
    const table = writing(5);
    table.answerAll();
    const [a] = authors(table);
    const voters = table.ids.filter((id) => !authors(table).includes(id));
    table.leave(a!);
    expect(card(table, voters[0]).battle!.jokes).toHaveLength(2);
    table.answer(voters[0]!, 0);
    table.answer(voters[1]!, 0);
    table.leave(voters[2]!);
    expect(table.trip.step.kind).toBe('reveal');
    // Left on the reveal: the next battle does not wait for them, and what is shown stays.
    expect(card(table, voters[0]).battle!.counts).toEqual([2, 0]);
    expect(table.view(voters[0]!).game.trip!.names[a!]).toBeTruthy();
  });

  it('somebody leaves during a reveal: the next battle does not wait for them', () => {
    const table = writing(6);
    table.answerAll();
    table.answerAll();
    expect(table.trip.step.kind).toBe('reveal');
    const next = data(table).battles[1]!.jokes.map(({ authorId }) => authorId);
    const voter = table.ids.find((id) => !next.includes(id) && id !== 'p1')!;
    table.leave(voter);
    table.next(table.room.hostId);
    expect(data(table).voters).not.toContain(voter);
    expect(data(table).voters).toHaveLength(3);
    table.answerAll();
    expect(table.trip.step.kind).toBe('reveal');
  });

  it('a voter leaves during the reveal: what is shown stays as it is', () => {
    const table = writing(5);
    table.answerAll();
    const voters = table.ids.filter((id) => !authors(table).includes(id));
    for (const id of voters) table.answer(id, 0);
    const shown = card(table, voters[0]).battle;
    expect(shown!.counts).toEqual([3, 0]);
    table.leave(voters[1]!);
    expect(card(table, voters[0]).battle).toEqual(shown);
  });

  it('offline voters: the battles go on by themselves to the next reveal, not further', () => {
    const table = writing();
    table.answerAll();
    const voters = table.ids.filter((id) => !authors(table).includes(id));
    table.drop(voters[0]!);
    table.answer(voters[1]!, 0);
    table.wait(15_000);
    expect(table.trip.step.kind).toBe('reveal');
    table.wait(60_000);
    expect(card(table).battle!.number).toBe(1);
  });

  it('the hero of a task does not write about themselves, if there is somebody else to', () => {
    let withHero = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const table = writing(4 + (seed % 7), { level: 1 }, seed);
      for (const { text, authors } of data(table).tasks) {
        expect(text).not.toMatch(/[{}]/);
        const names = [...text.matchAll(/P\d+/g)].map(([name]) => name.toLowerCase());
        if (names.length > 0) withHero++;
        for (const name of names) expect(authors).not.toContain(name);
      }
    }
    expect(withHero).toBeGreaterThan(5);
  });

  it('every task is remembered, and none comes twice an evening while there are new ones', () => {
    const table = new Table(10, { length: 'long' });
    const dealt: string[] = [];
    for (let trip = 0; trip < 2; trip++) {
      table.start();
      table.playUntil(({ current, step }) => {
        if (current?.card.type === 'quip' && !dealt.includes(current.card.id)) dealt.push(...current.card.ids);
        return step.kind === 'table' && false;
      });
    }
    expect(dealt).toHaveLength(20);
    expect(new Set(dealt).size).toBe(20);
    for (const id of dealt) expect(table.room.game.memory.seenCards).toContain(id);
  });

  it('jokes are for their own titles: a minute of writing makes nobody slow', () => {
    const table = writing();
    const before = structuredClone(table.trip.tallies);
    table.wait(50_000);
    table.answerAll();
    table.answerAll();
    const { p1, p2, p3, p4 } = table.trip.tallies;
    for (const [id, tally] of Object.entries({ p1, p2, p3, p4 })) expect(tally).toMatchObject({ answers: before[id]!.answers, thinkingMs: before[id]!.thinkingMs });
    expect([p1, p2, p3, p4].reduce((sum, tally) => sum + tally!.laughs, 0)).toBe(2);
  });

  it('the narrator speaks of a knockout and of a tie', () => {
    const lineOf = (players: number, vote: (i: number) => number) => {
      const table = writing(players);
      table.answerAll();
      const voters = table.ids.filter((id) => !authors(table).includes(id));
      voters.forEach((id, i) => table.answer(id, vote(i)));
      return table.view().game.line;
    };
    expect(content.lines.quip_knockout).toContain(lineOf(6, () => 0));
    expect(content.lines.quip_tie).toContain(lineOf(4, (i) => i));
  });
});
