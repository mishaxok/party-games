// npm run who:sim [trips] [final]  Plays trips by chance and prints what the points come to: after a change in
// scoring.ts, is the final still worth waiting for? The target is 15–22% of all the points (docs/SPEC-who.md, 13).
// A fixture, so that it is type-checked but never gets into the build.
import { WHO_FINALS, WHO_LENGTHS, type Drawing, type WhoFinal, type WhoLength } from '@party/shared';
import { FINAL_ID } from './plan.js';
import type { Points } from './scoring.js';
import { tripOf } from './state.js';
import { seeded, Table } from './table.fixture.js';

type Random = () => number;

/** How often a player gives the answer most would give: strangers never, friends about half the time. */
const MODELS = { strangers: 0, friends: 0.5 };
const PLAYERS = [3, 4, 5, 6, 7, 8, 9, 10];
/** How often a player puts a joker where there can be one. */
const JOKER_CHANCE = 0.2;
/** Longer than any step at any pace. */
const LONG_MS = 10 * 60_000;

const anyOf = <T>(items: readonly T[], random: Random): T => items[Math.floor(random() * items.length)]!;

/** An answer by chance to what is on the player's screen; null: nothing to answer. */
function anyAnswer(table: Table, playerId: string, alike: number, random: Random): string | number | string[] | number[] | Drawing | null {
  const card = table.view(playerId).game.trip!.card!;
  const oneOf = (count: number, except: number | null = null) => anyOf(Array.from({ length: count }, (_, i) => i).filter((i) => i !== except), random);
  if (('entry' in card && card.entry) || ('words' in card && card.words)) return table.someAnswer(playerId);
  switch (card.type) {
    case 'vote': {
      // The same favourite on every phone, another one on the next card.
      const favourite = table.trip.stepCount % card.candidates.length;
      return random() < alike ? card.candidates[favourite]! : anyOf(card.candidates, random);
    }
    case 'whose':
      return anyOf(card.candidates, random);
    case 'hero':
      return random() < alike ? 0 : oneOf(card.options.length);
    case 'quip':
    case 'remix':
      return card.battle!.canVote ? oneOf(card.battle!.jokes.length, card.battle!.own) : null;
    case 'context': {
      const options = card.pairs!.flatMap((_, i) => (card.own.includes(i) ? [] : [i]));
      return card.canVote ? anyOf(options, random) : null;
    }
    case 'truthWorld':
      return oneOf(card.options!.length, card.own);
    case 'truthHero':
      return card.heroId === playerId ? null : oneOf(card.options!.length, card.own);
    case 'mimic': {
      const others = card.pictures!.flatMap(({ authorId }) => (authorId === playerId ? [] : [authorId]));
      return card.canVote ? anyOf(others, random) : null;
    }
    case 'doodle':
      if (card.stage === 'photo') return table.someAnswer(playerId);
      return card.canVote ? oneOf(card.drawings!.length, card.own) : null;
    case 'warp': {
      if (card.stage !== 'voting') return table.someAnswer(playerId);
      const others = card.faces!.flatMap(({ authorId }) => (authorId === playerId ? [] : [authorId]));
      return card.canVote ? anyOf(others, random) : null;
    }
    case 'passItOn':
      if (card.stage !== 'voting') return table.someAnswer(playerId);
      return card.canVote ? oneOf(card.portraits!.length, card.own) : null;
    case 'sync':
      return null; // not on a trip
    case 'twoTruths':
      return card.turn!.authorId === playerId ? null : oneOf(card.turn!.statements.length);
  }
}

const sumOf = (points: Points) => Object.values(points).reduce((sum, n) => sum + n, 0);

function leadersOf(points: Points, ids: readonly string[]): string[] {
  const most = Math.max(...ids.map((id) => points[id] ?? 0));
  return ids.filter((id) => (points[id] ?? 0) === most);
}

/** One trip with all the cards. `newLeader`: whoever wins was not even among the first before the final. */
export function playTrip(players: number, length: WhoLength, alike: number, seed: number, finalCard: WhoFinal = 'twoTruths') {
  const random = seeded(seed * 7919 + players);
  const table = new Table(players, { length, finalCard }, seed);
  if (table.start() !== 'ok') throw new Error('the trip does not start');
  let beforeFinal: Points = {};
  let points: Points = {};
  while (tripOf(table.room.game)) {
    const { step, scores, plan, position } = table.trip;
    points = scores;
    if (plan[position.stop]!.id !== FINAL_ID) beforeFinal = scores;
    if (step.kind !== 'choice') {
      if (table.next() !== 'ok') throw new Error('"Next" does not work');
      continue;
    }
    for (const id of table.ids) {
      if (table.trip.step.id !== step.id) break;
      const { card } = table.view(id).game.trip!;
      if (card?.type === 'mimic' && card.entry) {
        if (table.photo(id, `photo of ${id}`) !== 'ok') throw new Error('a photo is refused');
        continue;
      }
      const answer = anyAnswer(table, id, alike, random);
      if (answer === null) continue;
      const joker = Boolean(table.view(id).game.trip!.card!.joker?.left) && random() < JOKER_CHANCE;
      if (table.answer(id, answer, step.id, joker) !== 'ok') throw new Error('an answer is refused');
    }
    // Nobody is slow here, but a step with nobody to wait for must not hold the trip.
    if (tripOf(table.room.game) && table.trip.step.id === step.id) table.wait(LONG_MS);
  }
  const before = leadersOf(beforeFinal, table.ids);
  return {
    total: sumOf(points),
    final: sumOf(points) - sumOf(beforeFinal),
    newLeader: !leadersOf(points, table.ids).some((id) => before.includes(id)),
  };
}

function print(trips: number, finalCard: WhoFinal): void {
  for (const [model, alike] of Object.entries(MODELS)) {
    console.log(`\n${model}: the same answer in ${alike * 100}% of the votes and guesses, ${trips} trips each`);
    console.log('length  players  points of a player  the final  a new leader');
    for (const length of WHO_LENGTHS) {
      for (const players of PLAYERS) {
        const played = Array.from({ length: trips }, (_, i) => playTrip(players, length, alike, i + 1, finalCard));
        const sum = (count: (trip: (typeof played)[number]) => number) => played.reduce((all, trip) => all + count(trip), 0);
        const total = sum((trip) => trip.total);
        const percent = (part: number, whole: number) => `${((100 * part) / whole).toFixed(0)}%`;
        console.log([
          length.padEnd(6),
          String(players).padStart(8),
          String(Math.round(total / trips / players)).padStart(19),
          percent(sum((trip) => trip.final), total).padStart(10),
          percent(sum((trip) => Number(trip.newLeader)), trips).padStart(13),
        ].join(' '));
      }
    }
  }
}

if (import.meta.main) {
  const trips = Number(process.argv[2] ?? 100);
  if (!Number.isInteger(trips) || trips < 1) throw new Error('How many trips? A whole number from 1');
  const finalCard = WHO_FINALS.find((one) => one === (process.argv[3] ?? 'twoTruths'));
  if (!finalCard) throw new Error(`Which final? ${WHO_FINALS.join(' or ')}`);
  print(trips, finalCard);
}
