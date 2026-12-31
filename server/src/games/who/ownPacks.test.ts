import { describe, expect, it } from 'vitest';
import { MAX_WHO_PACKS, type Pack, type QuestionItem, type WhoSettings } from '@party/shared';
import { addOwnPack, restoreSlot, toKeep, toOwnPack, withOwnCards } from './ownPacks.js';
import { anotherCard, buildPlan, cardById, dealQuips, dealRound, syncPlan } from './plan.js';
import { defaultSettings } from './settings.js';
import { newWhoSlot, type WhoSlot } from './state.js';
import { content, PLAIN, seeded, Table } from './table.fixture.js';

const packOf = (id: string, items: QuestionItem[]): Pack => ({
  id, type: 'questions', title: `Pack ${id}`, lang: 'ru', items, builtIn: false, createdAt: null, updatedAt: null,
});
const votes = (n: number, mark = 'v') => Array.from({ length: n }, (_, i) => ({ text: `Кто ${mark}${i}?` }));
const heroes = (n: number) => Array.from({ length: n }, (_, i) => ({ text: `Что {hero} ест ${i}?`, options: ['Суп', 'Торт'] }));
const quips = (n: number) => Array.from({ length: n }, (_, i) => ({ text: `Кот ${i}: ___` }));

const added = (pack: Pack, slot: WhoSlot = newWhoSlot(defaultSettings())): WhoSlot => {
  const result = addOwnPack(slot, pack);
  if (!result.ok) throw new Error(result.error);
  return result.slot;
};
const players = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
const fresh = { seenCards: [], seenStops: [] };

describe('what a company remembers of its room', () => {
  it('what was seen, in the same order, and nothing else', () => {
    const slot = newWhoSlot(defaultSettings());
    const memory = { ...slot.memory, seenCards: ['b', 'a'], seenStops: ['cafe'], adults: ['p1'], tripNumber: 3 };
    const kept: unknown = JSON.parse(JSON.stringify(toKeep(memory)));
    expect(kept).toEqual({ seenCards: ['b', 'a'], seenStops: ['cafe'] });
    expect(restoreSlot(null, [], kept).memory).toEqual({ ...slot.memory, seenCards: ['b', 'a'], seenStops: ['cafe'] });
  });

  it('whatever has been saved, the room opens; the oldest are forgotten', () => {
    for (const kept of [null, undefined, 'x', 5, [], {}, { seenCards: 'x', seenStops: null }]) {
      expect(restoreSlot(null, [], kept).memory).toMatchObject({ seenCards: [], seenStops: [] });
    }
    expect(restoreSlot(null, [], { seenCards: ['a', 1, null, 'b'] }).memory.seenCards).toEqual(['a', 'b']);
    const many = Array.from({ length: 5000 }, (_, i) => `c${i}`);
    const { seenCards } = restoreSlot(null, [], { seenCards: many }).memory;
    expect(seenCards.length).toBeLessThan(5000);
    expect(seenCards.at(-1)).toBe('c4999');
  });

  it('own questions are remembered without their texts', () => {
    const [card] = toOwnPack(packOf('a', [{ text: 'Кто секрет?' }]))!.cards;
    expect(card!.id).toMatch(/^a\/[\w-]{16}$/);
    // Another way to write the same is the same question.
    expect(toOwnPack(packOf('a', [{ text: 'кто  СЕКРЕТ?' }]))!.cards[0]!.id).toBe(card!.id);
  });
});

describe('own packs of questions', () => {
  it('a question becomes a card of its kind; pictures are shown as pictures', () => {
    const own = toOwnPack(packOf('a', [...votes(1), ...quips(1), ...heroes(1), { text: 'Какой день?', options: ['🔥', '🌧️'] }]))!;
    expect(own.cards.map(({ type }) => type)).toEqual(['vote', 'quip', 'hero', 'hero']);
    expect(own.cards[2]).toMatchObject({ options: ['Суп', 'Торт'] });
    expect(own.cards[2]).not.toHaveProperty('optionsKind');
    expect(own.cards[3]).toMatchObject({ optionsKind: 'emoji' });
  });

  it('a trip takes them first, each once, then the questions of the game', () => {
    const slot = added(packOf('a', [...votes(4), ...heroes(3)]));
    const settings: WhoSettings = { ...slot.settings, ...PLAIN };
    const played = withOwnCards(content, slot);
    for (let seed = 1; seed <= 20; seed++) {
      const ids = buildPlan(played, settings, fresh, seeded(seed), 5).flatMap(({ cards }) => cards.map(({ id }) => id));
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.filter((id) => id.startsWith('a/'))).toHaveLength(7);
      for (const id of ids) expect(cardById(played, id).id).toBe(id);
    }
  });

  it('those the room has seen wait until there is nothing new', () => {
    const slot = added(packOf('a', votes(4)));
    const seenCards = toOwnPack(packOf('a', votes(4)))!.cards.map(({ id }) => id);
    const plan = buildPlan(withOwnCards(content, slot), { ...slot.settings, ...PLAIN }, { ...fresh, seenCards }, seeded(1), 5);
    expect(JSON.stringify(plan)).not.toContain('a/');
  });

  it('are in a trip for two, without the jokes', () => {
    const slot = added(packOf('a', [...votes(2), ...heroes(2), ...quips(5)]));
    const ids = syncPlan(withOwnCards(content, slot), slot.settings, fresh, seeded(2)).flatMap(({ cards }) => cards.map(({ id }) => id));
    expect(ids.filter((id) => id.startsWith('a/'))).toHaveLength(4);
  });

  it('are the jokes of a trip and of the evening, but not of its final', () => {
    const played = withOwnCards(content, added(packOf('a', quips(5))));
    const known = { except: new Set<string>(), seen: [] };
    const first = content.stops[0]!.cards.find(({ type }) => type === 'quip')!.id;
    const trip = dealQuips(played, defaultSettings(), { stopId: content.stops[0]!.id, first, ...known }, players(6), seeded(3));
    expect(trip.ids.slice(1).every((id) => id.startsWith('a/'))).toBe(true);
    const ownOf = (round: number) => dealRound(played, 1, { round, ...known }, players(5), seeded(3)).ids.filter((id) => id.startsWith('a/')).length;
    expect([ownOf(0), ownOf(1), ownOf(2)]).toEqual([5, 5, 0]);
  });

  it('"another question" is an own one too', () => {
    const played = withOwnCards(content, added(packOf('a', votes(1))));
    const other = anotherCard(played, defaultSettings(), { stopId: content.stops[0]!.id, type: 'vote', except: new Set(), seen: [] }, seeded(1));
    expect(other!.id).toMatch(/^a\//);
  });

  it('the same question of two packs comes once, and only chosen packs are played', () => {
    const both = added(packOf('b', votes(3)), added(packOf('a', votes(2))));
    expect(withOwnCards(content, both)).toMatchObject({ own: { length: 3 } });
    const one = { ...both, settings: { ...both.settings, packIds: ['a'] } };
    expect(withOwnCards(content, one)).toMatchObject({ own: { length: 2 } });
    expect(withOwnCards(content, { ...both, settings: { ...both.settings, packIds: [] } })).toBe(content);
  });

  it('a pack added again is taken anew; there is a limit', () => {
    let slot = added(packOf('a', votes(1)));
    slot = added(packOf('a', votes(2)), slot);
    expect(slot.memory.packs.map(({ cards }) => cards.length)).toEqual([2]);
    for (let i = 1; i < MAX_WHO_PACKS; i++) slot = added(packOf(`x${i}`, votes(1)), slot);
    expect(addOwnPack(slot, packOf('more', votes(1)))).toEqual({ ok: false, error: 'TOO_MANY_PACKS' });
    expect(addOwnPack(slot, packOf('a', votes(3)))).toMatchObject({ ok: true });
  });

  it("a company's room gets back only its owner's packs", () => {
    const saved = { ...defaultSettings(), packIds: ['a', 'gone'] };
    const slot = restoreSlot(saved, [packOf('a', votes(2)), packOf('other', votes(2))]);
    expect(slot.settings.packIds).toEqual(['a']);
    expect(slot.memory.packs.map(({ id }) => id)).toEqual(['a']);
    const { packIds: _, ...old } = saved; // saved before there were packs
    expect(restoreSlot(old, []).settings.packIds).toEqual([]);
  });

  it('words are for another game', () => {
    const words: Pack = { ...packOf('w', []), type: 'words', items: [{ text: 'Кот' }] };
    expect(addOwnPack(newWhoSlot(defaultSettings()), words)).toEqual({ ok: false, error: 'PACK_NOT_FOUND' });
  });
});

describe('own packs at the table', () => {
  it('the phones get the names and the sizes, never the questions before their time', () => {
    const table = new Table(4, PLAIN);
    table.room = { ...table.room, game: added(packOf('a', votes(30, 'secret')), table.room.game) };
    const view = table.view('p2');
    expect(view.game.ownPacks).toEqual([{ id: 'a', title: 'Pack a', questions: 30 }]);
    expect(JSON.stringify(view)).not.toContain('secret');
    expect(table.change({ packIds: [] })).toBe('ok');
    expect(table.change({ packIds: ['a', 'a'] })).toBe('ok');
    expect(table.room.game.settings.packIds).toEqual(['a']);
    expect(table.change({ packIds: ['nope'] })).toBe('INVALID_SETTINGS');
    expect(table.change({ packIds: 'a' })).toBe('INVALID_SETTINGS');
    expect(table.start()).toBe('ok');
    expect(JSON.stringify(table.view('p2'))).not.toContain('secret'); // the stop is introduced first
    table.toCard('vote');
    expect(JSON.stringify(table.view('p2').game.trip)).toContain('secret');
    expect(JSON.stringify(table.view('p2')).match(/secret/g)).toHaveLength(1);
    expect(addOwnPack(table.room.game, packOf('b', votes(1)))).toEqual({ ok: false, error: 'GAME_IN_PROGRESS' });
  });
});
