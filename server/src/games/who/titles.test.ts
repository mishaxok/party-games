import { describe, expect, it } from 'vitest';
import type { WhoLength, WhoTitle } from '@party/shared';
import { answering, NO_TALLY } from './tally.js';
import { deedsOf, giveTitles, type Deeds, type TripFacts } from './titles.js';
import { content, seeded, Table } from './table.fixture.js';

const trip: TripFacts = { cardsPlayed: 10, anonymous: false };
/** Players who differ from the others only by what is given. */
const company = (...all: Partial<Deeds>[]): Deeds[] =>
  all.map((deeds, i) => ({ ...NO_TALLY, id: 'abcdefghij'[i]!, places: [], jokersLeft: 0, ...deeds }));

describe('a title is given for what the player did', () => {
  const cases: [WhoTitle, Partial<Deeds>, Partial<Deeds>][] = [
    ['telepath', { others: 10, agreed: 9 }, { others: 10, agreed: 4 }],
    ['star', { named: 7 }, { named: 1 }],
    ['openBook', { guesses: 4, guessed: 4 }, { guesses: 4, guessed: 2 }],
    ['darkHorse', { guesses: 4, guessed: 0 }, { guesses: 4, guessed: 2 }],
    ['allIn', { jokerPoints: 900 }, { jokerPoints: 50 }],
    ['lightning', { answers: 10, thinkingMs: 20_000 }, { answers: 10, thinkingMs: 90_000 }],
    ['philosopher', { answers: 10, thinkingMs: 200_000 }, { answers: 10, thinkingMs: 90_000 }],
    ['comeback', { places: [4, 3, 1] }, { places: [1, 1, 2] }],
    ['steady', { places: [2, 2, 2] }, { places: [1, 3, 1] }],
    ['secondThought', { changes: 5 }, { changes: 1 }],
    ['selfCritic', { self: 3 }, { self: 1 }],
    ['thrifty', { jokersLeft: 3 }, { jokersLeft: 1 }],
    ['soul', { laughs: 6 }, { laughs: 1 }],
    ['liar', { fooled: 3 }, { fooled: 1 }],
    ['lieDetector', { truths: 2 }, { truths: 1 }],
    ['brevity', { texts: 2, letters: 10 }, { texts: 2, letters: 60 }],
    ['novelist', { texts: 2, letters: 100 }, { texts: 2, letters: 20 }],
    ['knockout', { laughs: 3, knockouts: 1 }, { laughs: 3 }],
  ];
  it.each(cases)('%s', (title, most, others) => {
    const given = giveTitles(company(others, most, others, others), trip);
    expect(given.b).toBe(title);
  });
  it('greyCardinal and ownOpinion: the fewest', () => {
    const votes = (named: number, agreed: number) => ({ named, others: 10, agreed });
    expect(giveTitles(company(votes(5, 5), votes(0, 5), votes(5, 5), votes(5, 5)), trip).b).toBe('greyCardinal');
    expect(giveTitles(company(votes(5, 5), votes(5, 1), votes(5, 5), votes(5, 5)), trip).b).toBe('ownOpinion');
  });
  it('nothing to tell: everybody is good company', () => {
    expect(giveTitles(company({}, {}, {}), trip)).toEqual({ a: 'company', b: 'company', c: 'company' });
    // All the same is no reason either.
    const same = { others: 5, agreed: 2, named: 2, answers: 10, thinkingMs: 5000, jokersLeft: 2 };
    expect(new Set(Object.values(giveTitles(company(same, same, same), trip)))).toEqual(new Set(['company']));
  });
  it('one quick answer is no lightning', () => {
    const slow = { answers: 10, thinkingMs: 100_000 };
    const given = giveTitles(company({ answers: 1, thinkingMs: 100 }, { ...slow, thinkingMs: 80_000 }, slow, slow), trip);
    expect(given.a).not.toBe('lightning');
    expect(given.b).toBe('lightning');
  });
  it('the clearest winner first: the one who is best at two things gets the one with the greater lead', () => {
    const given = giveTitles(company({ named: 9, jokerPoints: 500 }, { named: 8, jokerPoints: 0 }, { named: 0 }, { named: 0 }), trip);
    expect(given.a).toBe('allIn');
    expect(given.b).toBe('star'); // true of them as well: in the better half
  });
  it('a title is never given to somebody of the worse half', () => {
    const given = giveTitles(company({ named: 9, jokerPoints: 500 }, { named: 1 }, { named: 5 }, { named: 5 }), trip);
    expect(given.b).toBe('company');
  });
  it('anonymous votes: nothing about voting for oneself', () => {
    const all = company({ self: 3 }, {}, {});
    expect(giveTitles(all, trip).a).toBe('selfCritic');
    expect(giveTitles(all, { ...trip, anonymous: true }).a).toBe('company');
  });
});

it('a joker on the same answer is no second thought', () => {
  const first = answering(undefined, 'p1', 3000);
  expect(answering(first, 'p1', 8000)).toBe(first);
  expect(answering(first, 'p2', 8000)).toEqual({ last: 'p2', ms: 8000, changes: 1 });
});

it('whoever was never counted has empty hands, not a crash', () => {
  expect(deedsOf(['x'], {}, {}, () => 2)).toEqual([{ ...NO_TALLY, id: 'x', places: [], jokersLeft: 2 }]);
});

/** Plays to the end with everybody answering as they like; some don't, some use a joker. */
function playAtRandom(players: number, length: WhoLength, seed: number, anonymous = false): Table {
  // Every other trip ends with the other final.
  const table = new Table(players, { length, anonymous, finalCard: seed % 2 ? 'twoTruths' : 'passItOn' }, seed);
  const random = seeded(seed + 1000);
  expect(table.start()).toBe('ok');
  for (let i = 0; table.view().phase === 'playing'; i++) {
    if (i > 500) throw new Error('never got there');
    if (table.trip.step.kind !== 'choice') {
      expect(table.next()).toBe('ok');
      continue;
    }
    const { id } = table.trip.step;
    const card = table.view().game.trip!.card!;
    const options = card.type === 'vote' ? card.candidates : card.type === 'hero' ? card.options.map((_, n) => n) : [];
    for (const player of table.ids) {
      if (table.trip.step.id !== id) break;
      table.wait(Math.floor(random() * 3000));
      if (table.trip.step.id !== id || random() < 0.05) continue;
      if (card.type === 'quip' || card.type === 'remix' || card.type === 'context' || card.type === 'mimic' || card.type === 'doodle' || card.type === 'warp' || card.type === 'passItOn' || card.type === 'truthHero' || card.type === 'twoTruths' || card.type === 'truthWorld' || card.type === 'whose') {
        if (card.type === 'mimic' && card.entry) {
          expect(table.photo(player, `photo of ${player}`)).toBe('ok');
          continue;
        }
        const own = table.someAnswer(player);
        if (own !== null) expect(table.answer(player, own, id)).toBe('ok');
        continue;
      }
      const joker = Boolean(table.view(player).game.trip!.card!.joker?.left) && random() < 0.3;
      expect(table.answer(player, options[Math.floor(random() * options.length)]!, id, joker)).toBe('ok');
    }
    if (table.trip.step.id === id) table.wait(120_000);
  }
  return table;
}

describe('whole trips', () => {
  it.each([3, 4, 5, 6, 7, 8, 9, 10])('%i players: everybody has a title, no two the same', (players) => {
    let [people, goodCompany] = [0, 0];
    for (const length of ['short', 'normal', 'long'] as const) {
      for (let seed = 1; seed <= 6; seed++) {
        const { titles, table: rows } = playAtRandom(players, length, seed, seed === 6).view().game.results!;
        expect(Object.keys(titles).sort()).toEqual(rows.map((row) => row.playerId).sort());
        const own = Object.values(titles).filter((title) => title !== 'company');
        expect(new Set(own).size).toBe(own.length);
        if (seed === 6 && players >= 4) expect(own).not.toContain('selfCritic');
        people += players;
        goodCompany += players - own.length;
      }
    }
    // The spare one for several is a rare guest.
    expect(goodCompany / people).toBeLessThan(0.1);
  });

  it('no line twice a trip, none that names a voter in anonymous mode', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const anonymous = seed % 2 === 0;
      const table = new Table(5, { length: 'long', anonymous }, seed);
      const random = seeded(seed);
      table.start();
      let said: string[] = [];
      while (table.view().phase === 'playing') {
        said = table.trip.said;
        if (table.trip.step.kind === 'choice') table.answerAll(table.trip.current!.card.type === 'vote' ? `p${1 + Math.floor(random() * 5)}` : Math.floor(random() * 2));
        else expect(table.next()).toBe('ok');
      }
      expect(new Set(said).size).toBe(said.length);
      expect(said.length).toBeGreaterThan(0);
      if (anonymous) for (const event of ['vote_self', 'joker_win', 'joker_lost'] as const) expect(said.filter((line) => content.lines[event].includes(line))).toEqual([]);
    }
  });

  it('those who have left get no title, those who stay do', () => {
    const table = new Table(4, { length: 'short' });
    table.start();
    table.toCard('hero');
    table.leave('p4');
    table.leave('p3');
    const { titles, early } = table.view().game.results!;
    expect(early).toBe(true);
    expect(Object.keys(titles).sort()).toEqual(['p1', 'p2']);
  });
});
