import { describe, expect, it } from 'vitest';
import { CAMERA_CARDS, cameraStops, chosenSpecialCards, WHO_LENGTHS, WHO_LEVELS, WHO_STOPS, WHO_THEMES, type WhoSettings } from '@party/shared';
import { allowedStops, anotherCard, buildPlan, cardById, nextHero } from './plan.js';
import { defaultSettings } from './settings.js';
import { content, PLAIN, seeded, Table } from './table.fixture.js';

const settingsOf = (patch: Partial<WhoSettings>): WhoSettings => ({ ...defaultSettings(), ...patch });
const nothingSeen = { seenCards: [], seenStops: [] };
const stopOf = (id: string) => content.stops.find((stop) => stop.id === id)!;

describe('buildPlan', () => {
  it('hundreds of trips of every length and level: the right stops and cards, nothing twice', () => {
    const random = seeded(7);
    for (const length of WHO_LENGTHS) {
      for (const level of WHO_LEVELS) {
        for (let i = 0; i < 200; i++) {
          const plan = buildPlan(content, settingsOf({ length, level }), nothingSeen, random, 4);
          expect(plan).toHaveLength(WHO_STOPS[length]);
          expect(new Set(plan.map((stop) => stop.id)).size).toBe(plan.length);
          const ids = plan.flatMap((stop) => stop.cards.map((card) => card.id));
          expect(new Set(ids).size).toBe(ids.length);
          expect(plan.map((stop) => stop.cards.at(-1)!.type)).toEqual({
            short: ['whose', 'quip'],
            normal: ['whose', 'truthHero', 'quip', 'truthWorld'],
            long: ['whose', 'truthHero', 'quip', 'truthWorld', 'remix', level === 0 ? 'truthHero' : 'context'],
          }[length]);
          for (const [i, stop] of plan.entries()) {
            expect(stopOf(stop.id).level).toBeLessThanOrEqual(level);
            expect(stop.cards.slice(0, 4).map((card) => card.type)).toEqual(['vote', 'vote', 'hero', 'hero']);
            expect(stop.cards).toHaveLength(cameraStops({ length, camera: true }).includes(i) ? 6 : 5);
            // One comparison for all the cards: thousands of them are slow.
            const wrong = stop.cards.filter(({ type }) => type !== 'truthWorld' && !['remix', 'context', ...CAMERA_CARDS].includes(type)).filter(({ id, type }) => !id.startsWith(`${stop.id}.${type}.`) || cardById(content, id).level > level);
            expect(wrong).toEqual([]);
          }
        }
      }
    }
  }, 20_000); // 1800 trips: a busy computer needs more than the usual five seconds

  it('any special cards turned off, three to ten players: every stop still ends with one, or has a third vote', () => {
    const random = seeded(11);
    const turned = [true, false];
    for (const length of WHO_LENGTHS) {
      for (let players = 3; players <= 10; players++) {
        for (const jokes of turned) for (const whose of turned) for (const heroTruth of turned) for (const facts of turned) for (const remix of turned) for (const context of turned) {
          const settings = settingsOf({ length, jokes, whose, heroTruth, facts, remix, context });
          const special = chosenSpecialCards(settings, players);
          const plan = buildPlan(content, settings, nothingSeen, random, players);
          const isCamera = (type: string) => (CAMERA_CARDS as readonly string[]).includes(type);
          expect(plan.map((stop) => stop.cards.map(({ type }) => (isCamera(type) ? 'camera' : type)))).toEqual(
            special.map((card, i) => [...(card ? ['vote', 'vote', 'hero', 'hero'] : ['vote', 'vote', 'vote', 'hero', 'hero']), ...(cameraStops(settings).includes(i) ? ['camera'] : []), ...(card ? [card] : [])]),
          );
          const ids = plan.flatMap((stop) => stop.cards.map(({ id }) => id));
          expect(new Set(ids).size).toBe(ids.length);
        }
      }
    }
  });

  it('cards with a camera: one of the three on a normal trip, two on a long one, in any order', () => {
    const random = seeded(3);
    const dealt = (patch: Partial<WhoSettings>) =>
      Array.from({ length: 40 }, () => buildPlan(content, settingsOf(patch), nothingSeen, random, 4).flatMap(({ cards }) => cards.map(({ type }) => type)).filter((type) => (CAMERA_CARDS as readonly string[]).includes(type)).join());
    expect(new Set(dealt({ length: 'short' }))).toEqual(new Set(['']));
    expect(new Set(dealt({ length: 'normal' }))).toEqual(new Set(['mimic', 'doodle', 'warp']));
    expect(new Set(dealt({ length: 'long' }))).toEqual(new Set(['mimic,doodle', 'doodle,mimic', 'mimic,warp', 'warp,mimic', 'doodle,warp', 'warp,doodle']));
    // What the room has had comes last, the latest at the very end.
    const after = (seenCards: string[], length: 'normal' | 'long') =>
      new Set(Array.from({ length: 20 }, () => buildPlan(content, settingsOf({ length }), { seenCards, seenStops: [] }, random, 4).flatMap(({ cards }) => cards.map(({ type }) => type)).filter((type) => (CAMERA_CARDS as readonly string[]).includes(type)).join()));
    expect(after(['mimic.1', 'doodle.1'], 'normal')).toEqual(new Set(['warp']));
    expect(after(['warp.2', 'doodle.1', 'mimic.1', 'doodle.3'], 'long')).toEqual(new Set(['warp,mimic']));
    for (const length of ['normal', 'long'] as const) expect(new Set(dealt({ length, camera: false }))).toEqual(new Set(['']));
    // With no special cards it is the last of its stop.
    const plain = buildPlan(content, settingsOf({ ...PLAIN, camera: true }), nothingSeen, random, 4);
    expect(CAMERA_CARDS).toContain(plain[1]!.cards.at(-1)!.type);
  });

  it('three players have the jokes earlier: other cards will come between them', () => {
    for (const [length, stops] of [['short', [2]], ['normal', [2]], ['long', [2, 5]]] as const) {
      const plan = buildPlan(content, settingsOf({ length }), nothingSeen, seeded(), 3);
      expect(plan.flatMap((stop, i) => (stop.cards.at(-1)!.type === 'quip' ? [i + 1] : []))).toEqual(stops);
    }
  });

  it('strange facts: once a trip, twice for three players on a long one, never the same', () => {
    for (const [length, players, stops] of [['short', 3, []], ['normal', 3, [3]], ['long', 3, [3, 6]], ['long', 10, [4]]] as const) {
      const plan = buildPlan(content, settingsOf({ length }), nothingSeen, seeded(), players);
      expect(plan.flatMap((stop, i) => (stop.cards.some(({ type }) => type === 'truthWorld') ? [i + 1] : []))).toEqual(stops);
      expect(buildPlan(content, settingsOf({ length, facts: false }), nothingSeen, seeded(), players).flatMap((stop) => stop.cards.map(({ type }) => type))).not.toContain('truthWorld');
    }
    // The room has heard all but one: that is the one.
    const seen = { seenCards: content.facts.map(({ id }) => id).filter((id) => id !== 'fact.7'), seenStops: [] };
    const ids = buildPlan(content, settingsOf({ length: 'long' }), seen, seeded(), 3).flatMap((stop) => stop.cards).filter(({ type }) => type === 'truthWorld').map(({ id }) => id);
    expect(ids).toEqual(['fact.7', 'fact.1']);
  });

  it('only the chosen themes, 18+ stops too', () => {
    const themes = WHO_THEMES.filter((theme) => theme !== 'love');
    const random = seeded();
    for (let i = 0; i < 100; i++) {
      const plan = buildPlan(content, settingsOf({ level: 2, themes }), nothingSeen, random, 4);
      expect(plan.map((stop) => stopOf(stop.id).theme)).not.toContain('love');
      expect(plan.map((stop) => stop.id)).toContain('party'); // the only 18+ stop left
    }
    expect(allowedStops(content, { level: 1, themes: ['party'] })).toEqual([]);
  });

  it.each([['short', 1], ['normal', 2], ['long', 2]] as const)('18+, %s: %i of the stops are for adults only', (length, adult) => {
    const random = seeded(3);
    for (let i = 0; i < 100; i++) {
      const plan = buildPlan(content, settingsOf({ level: 2, length }), nothingSeen, random, 4);
      expect(plan.filter((stop) => stopOf(stop.id).level === 2)).toHaveLength(adult);
    }
  });

  it('the level is a preference too: 18+ takes the hottest there is, friends mostly their own', () => {
    const random = seeded(5);
    const friends = Array.from({ length: 200 }, () => buildPlan(content, settingsOf({ level: 1 }), nothingSeen, random, 4))
      .flat()
      .flatMap((stop) => stop.cards.filter(({ type }) => type !== 'truthWorld' && !(CAMERA_CARDS as readonly string[]).includes(type)).map((card) => cardById(content, card.id).level));
    const share = friends.filter((level) => level === 1).length / friends.length;
    expect(share).toBeGreaterThan(0.6);
    expect(share).toBeLessThan(0.85);

    // 18+: a lower level only when the stop has no more of the higher one.
    const settings = settingsOf({ level: 2 });
    for (const stop of Array.from({ length: 100 }, () => buildPlan(content, settings, nothingSeen, random, 4)).flat()) {
      for (const type of ['vote', 'hero'] as const) {
        const chosen = stop.cards.filter((card) => card.type === type).map((card) => cardById(content, card.id).level);
        const best = stopOf(stop.id).cards.filter((card) => card.type === type).map((card) => card.level);
        expect(chosen).toEqual(best.sort((a, b) => b - a).slice(0, chosen.length));
      }
    }
  });

  it('remembers the evening: new questions while there are any, then the oldest ones', () => {
    const table = new Table(4, { length: 'long', final: false });
    const inOrder: string[] = [];
    for (let trip = 0; trip < 4; trip++) {
      expect(table.start()).toBe('ok');
      // These have no question yet: their id is the stop's.
      const cards = table.trip.plan.flatMap((stop) => stop.cards).filter(({ type }) => !['remix', 'context', ...CAMERA_CARDS].includes(type));
      inOrder.push(...cards.map(({ id }) => id));
      table.finish();
    }
    // 13 stops, 6 a trip: two trips go to different places, and four repeat no question.
    expect(new Set(inOrder).size).toBe(inOrder.length);
    expect(new Set(table.room.game.memory.seenStops).size).toBe(13);

    // One theme with two stops: soon there is nothing new, and what comes was seen the longest ago.
    const settings = settingsOf({ ...PLAIN, level: 0, length: 'short', themes: ['internet', 'home'] });
    const votes = stopOf('group-chat').cards.filter((c) => c.type === 'vote' && c.level === 0).map((c) => c.id);
    const plan = buildPlan(content, settings, { seenCards: votes, seenStops: [] }, seeded(), 4);
    const again = plan.find((stop) => stop.id === 'group-chat')!.cards.slice(0, 3).map((card) => card.id);
    expect(again).toEqual(votes.slice(0, 3));
  });
});

describe('another question', () => {
  const settings = settingsOf({ level: 1 });
  const here = { stopId: 'night-train', type: 'vote' as const };
  const cards = stopOf('night-train').cards.filter((c) => c.type === 'vote').map((c) => c.id);

  it('is of the same stop while it has a new one, then of another, and never one of this trip', () => {
    const near = anotherCard(content, settings, { ...here, except: new Set(cards.slice(1)), seen: [] }, seeded());
    expect(near?.id).toBe(cards[0]);
    const far = anotherCard(content, settings, { ...here, except: new Set(), seen: cards }, seeded());
    expect(far?.type).toBe('vote');
    expect(cards).not.toContain(far?.id);
    const every = content.stops.flatMap((stop) => stop.cards.map((c) => c.id));
    expect(anotherCard(content, settings, { ...here, except: new Set(every), seen: [] }, seeded())).toBeUndefined();
    const old = anotherCard(content, settings, { ...here, except: new Set([cards[0]!]), seen: [...cards, ...every.filter((id) => !cards.includes(id))] }, seeded());
    expect(old?.id).toBe(cards[1]);
  });
});

describe('the queue of heroes', () => {
  it.each([3, 4, 5, 6, 7, 8, 9, 10])('%i players: everybody in turn, never twice in a row', (count) => {
    for (let seed = 1; seed <= 20; seed++) {
      const table = new Table(count, { length: 'long', level: 0 }, seed);
      table.start();
      const hasDoodle = table.trip.plan.some(({ cards }) => cards.some(({ type }) => type === 'doodle'));
      const heroes: string[] = [];
      let last: string | null = null; // some cards ask twice
      while (table.view().phase === 'playing') {
        const { current } = table.trip;
        if (current?.heroId && current.card.id !== last) heroes.push(current.heroId);
        last = current?.card.id ?? last;
        if (table.trip.step.kind === 'choice') table.answerAll();
        else expect(table.next()).toBe('ok'); // or this would never end
      }
      // "Finish the friend" has a hero, too, but not every long trip has that card.
      expect(heroes).toHaveLength(hasDoodle ? 15 : 14);
      heroes.forEach((hero, i) => expect(hero).not.toBe(heroes[i - 1]));
      const times = table.ids.map((id) => heroes.filter((hero) => hero === id).length);
      expect(Math.max(...times) - Math.min(...times)).toBeLessThanOrEqual(1);
    }
  });

  it('passes over a phone that is offline, unless all of them are', () => {
    const players = [{ id: 'a', offlineSince: 5 }, { id: 'b', offlineSince: null }, { id: 'c', offlineSince: null }];
    const queue = { heroCounts: { b: 3, c: 1 }, lastHero: 'c' };
    expect(nextHero(players, queue, seeded())).toBe('b');
    expect(nextHero(players.map((p) => ({ ...p, offlineSince: 5 })), queue, seeded())).toBe('a');
    expect(nextHero([players[2]!], queue, seeded())).toBe('c');
  });
});
