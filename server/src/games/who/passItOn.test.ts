// The final "pass it on": who draws on whose portrait, the three votes, the secret, and what stays for the results.
import { describe, expect, it } from 'vitest';
import { finalOf, packPoints, WHO_NO_PHOTO, WHO_PASSES, type Drawing, type WhoPassCard, type WhoSettings } from '@party/shared';
import { PASS, passPoints } from './scoring.js';
import { defaultSettings } from './settings.js';
import { content, PLAIN, Table } from './table.fixture.js';

const CIRCLE = { ...PLAIN, camera: true, length: 'short', finalCard: 'passItOn' } as const satisfies Partial<WhoSettings>;

function posing(players = 4, settings: Partial<WhoSettings> = {}, seed = 1): Table {
  const table = new Table(players, { ...CIRCLE, ...settings }, seed);
  expect(table.start()).toBe('ok');
  table.toCard('passItOn');
  return table;
}
const card = (table: Table, id: string | null = 'p1') => table.view(id).game.trip!.card as WhoPassCard;
const step = (table: Table) => table.view(table.ids[0]).game.trip!.step;
/** Everybody's is another one, on every pass. */
const drawingBy = (table: Table, id: string): Drawing => [[WHO_PASSES.indexOf(card(table, id).pass!), 1, packPoints([{ x: Number(id.slice(1)) / 20, y: 0.25 }])]];
const ownerFor = (table: Table, id: string) => card(table, id).portrait!.ownerId;

function drawing(...args: Parameters<typeof posing>): Table {
  const table = posing(...args);
  for (const id of table.ids) expect(table.photo(id, `photo of ${id}`)).toBe('ok');
  return table;
}
function drawAll(table: Table, ids = table.ids): void {
  for (const [id, lines] of ids.map((one) => [one, drawingBy(table, one)] as const)) expect(table.answer(id, lines)).toBe('ok');
}
function voting(...args: Parameters<typeof posing>): Table {
  const table = drawing(...args);
  for (const _ of WHO_PASSES) drawAll(table);
  return table;
}
/** Everybody votes for a drawing of this player, who votes for another one. */
function voteFor(table: Table, favourite: string): void {
  const number = card(table, favourite).own!;
  for (const id of table.ids) expect(table.answer(id, id === favourite ? (number + 1) % card(table).portraits!.length : number)).toBe('ok');
}

describe('"pass it on"', () => {
  it('selfies, three passes, three votes, then the results', () => {
    const table = posing();
    expect(table.view().game.trip).toMatchObject({ stop: { isFinal: true, times: 1 }, step: { kind: 'choice', durationMs: 45_000 } });
    expect(card(table)).toMatchObject({ stage: 'photo', pass: null, selfie: { photo: null, skipped: false }, portrait: null, portraits: null, joker: null, swapUntil: null });
    for (const id of table.ids) expect(table.photo(id, `photo of ${id}`)).toBe('ok');

    for (const [i, pass] of WHO_PASSES.entries()) {
      expect(step(table)).toMatchObject({ kind: 'choice', durationMs: 30_000 });
      expect(card(table)).toMatchObject({ stage: 'drawing', pass, selfie: null, entry: { drawing: [], ready: false }, answered: { count: 0, total: 4 } });
      const { portrait } = card(table);
      expect(portrait).toMatchObject({ photo: `photo of ${portrait!.ownerId}`, drawings: { length: i } });
      for (const wrong of [[], 'line', 0, WHO_NO_PHOTO]) expect(table.answer('p1', wrong as string)).toBe('INVALID_ANSWER');
      drawAll(table);
    }

    const before = { ...table.trip.scores };
    for (const pass of WHO_PASSES) {
      expect(step(table)).toMatchObject({ kind: 'choice', durationMs: 20_000 });
      expect(card(table)).toMatchObject({ stage: 'voting', pass, portrait: null, entry: null, canVote: true, mine: null, outcome: null });
      expect(card(table).portraits!.map(({ ownerId, drawings }) => [ownerId, drawings.length])).toEqual(table.ids.map((id) => [id, 3]));
      for (const wrong of [card(table).own!, 4, -1, 0.5, 'p2', null]) expect(table.answer('p1', wrong as number)).toBe('INVALID_ANSWER');
      voteFor(table, 'p2');
      const { outcome, points } = card(table);
      const number = card(table, 'p2').own!;
      expect([outcome!.authors[number], outcome!.counts[number]]).toEqual(['p2', 3]);
      expect(Object.keys(outcome!.votes!)).toHaveLength(4);
      expect(points!.p2).toBe(passPoints('short', 3, 4, 4));
      expect(table.next()).toBe('ok');
    }
    const { results } = table.view().game;
    expect(results).toMatchObject({ early: false, portraits: { length: 4 } });
    expect(results!.table.find(({ playerId }) => playerId === 'p2')!.points - (before.p2 ?? 0)).toBe(3 * passPoints('short', 3, 4, 4));
    expect(table.room.game.memory.seenCards).not.toContain('final');
  });

  it.each([3, 4, 5, 10])('%i players: nobody gets a portrait twice, and never one that another has', (players) => {
    for (let seed = 1; seed <= 5; seed++) {
      const table = drawing(players, {}, seed);
      const got: Record<string, string[]> = {};
      for (const [i, _] of WHO_PASSES.entries()) {
        expect(new Set(table.ids.map((id) => ownerFor(table, id))).size).toBe(players);
        for (const id of table.ids) (got[id] ??= []).push(ownerFor(table, id));
        // Three have only two others each: the last one is their own.
        for (const id of table.ids) expect(ownerFor(table, id) === id).toBe(players === 3 && i === 2);
        drawAll(table);
      }
      for (const portraits of Object.values(got)) expect(new Set(portraits).size).toBe(3);
    }
  });

  it('without a photo it is their animal, whether they said so or the time ran out', () => {
    const table = posing();
    table.photo('p1', 'photo');
    table.answer('p2', WHO_NO_PHOTO);
    table.wait(45_000);
    expect(card(table).stage).toBe('drawing');
    for (const id of table.ids) expect(card(table, id).portrait!.photo).toBe(ownerFor(table, id) === 'p1' ? 'photo' : null);
    expect(table.photo('p3', 'late')).toBe('INVALID_ACTION');
  });

  it('a draft counts when the time is over; who has drawn nothing leaves the portrait as it was', () => {
    const table = drawing();
    const [owner, other] = [ownerFor(table, 'p1'), ownerFor(table, 'p2')];
    table.send('p1', { type: 'draft', step: table.trip.step.id, texts: drawingBy(table, 'p1') });
    table.wait(30_000);
    expect(card(table).pass).toBe('pet');
    const drawn = (ownerId: string) => card(table, table.ids.find((id) => ownerFor(table, id) === ownerId)!).portrait!.drawings;
    expect([drawn(owner).length, drawn(other).length]).toEqual([1, 0]);
  });

  it('nothing is chosen from less than two drawings', () => {
    const table = drawing();
    table.answer('p1', drawingBy(table, 'p1'));
    table.wait(30_000);
    drawAll(table, ['p1', 'p2']);
    table.wait(60_000);
    // One hat, two pets, no background.
    expect(card(table)).toMatchObject({ stage: 'voting', pass: 'pet', portraits: { length: 2 } });
    table.answerAll();
    expect(step(table).kind).toBe('reveal');
    table.next();
    expect(table.view().game.results!.portraits.length).toBeGreaterThan(0);
  });

  it('nobody has drawn: a word about it, then the results', () => {
    const table = drawing();
    table.wait(90_000);
    expect(step(table).kind).toBe('reveal');
    expect(card(table)).toMatchObject({ stage: 'voting', pass: null, portraits: [], outcome: null, points: {} });
    table.next();
    expect(table.view().game.results).toMatchObject({ early: false, portraits: [] });
  });

  it('many portraits take longer to look at', () => {
    expect(step(voting(9)).durationMs).toBe(26_000);
  });

  it('the points grow with the trip, and there is a limit', () => {
    expect([passPoints('short', 1, 4, 4), passPoints('normal', 1, 4, 4), passPoints('long', 1, 4, 4)]).toEqual([PASS.short, PASS.normal, PASS.long]);
    expect(passPoints('normal', 9, 9, 10)).toBe(3 * PASS.normal);
    expect(passPoints('normal', 0, 0, 4)).toBe(0);
  });
});

describe('when it is played', () => {
  const settings = { ...defaultSettings(), finalCard: 'passItOn' } as const;
  it('on a trip, if the host has chosen it and the camera is on', () => {
    expect(finalOf(defaultSettings())).toBe('twoTruths');
    expect(finalOf(settings)).toBe('passItOn');
    expect(finalOf({ ...settings, camera: false })).toBe('twoTruths');
    expect(finalOf({ ...settings, final: false })).toBeNull();
    expect(finalOf({ ...settings, program: 'aboutUs' })).toBe('twoTruths');
    for (const program of ['jokes', 'lies', 'sync'] as const) expect(finalOf({ ...settings, program })).toBeNull();
    expect(new Table().change({ finalCard: 'sync' })).toBe('INVALID_SETTINGS');
  });

  it('the narrator does not say that everybody is about to lie', () => {
    const lies = content.silentOn.passItOn[0]!;
    const lines = (finalCard: WhoSettings['finalCard']) => new Set(Array.from({ length: 12 }, (_, seed) => {
      const table = new Table(4, { ...CIRCLE, finalCard }, seed + 1);
      table.start();
      table.playUntil((trip) => trip.plan[trip.position.stop]!.id === 'final');
      return table.view().game.line;
    }));
    expect(lines('twoTruths')).toContain(lies);
    expect(lines('passItOn')).not.toContain(lies);
    expect([...lines('passItOn')].every((line) => content.lines.final_start.includes(line!))).toBe(true);
  });
});

describe('nobody is told', () => {
  it('whose photos there are, while they are being taken', () => {
    const table = posing();
    table.photo('p2', 'secret photo');
    expect(card(table, 'p2').selfie).toEqual({ photo: 'secret photo', skipped: false });
    for (const id of ['p1', 'p3', null]) expect(JSON.stringify(table.view(id))).not.toContain('secret photo');
  });

  it('what is drawn on a portrait, except whoever has it now', () => {
    const table = drawing();
    drawAll(table);
    for (const id of table.ids) {
      const { portrait } = card(table, id);
      const [hat] = portrait!.drawings;
      for (const other of table.ids) expect(table.drawing(hat!, other) !== null, `${other} asks`).toBe(other === id);
      const others = table.ids.filter((one) => one !== id).map((one) => card(table, one).portrait!);
      const seen = JSON.stringify(table.view(id));
      for (const { photo, drawings } of others) for (const secret of [photo!, ...drawings]) expect(seen).not.toContain(secret);
    }
    expect(card(table, null)).toMatchObject({ portrait: null, entry: null });
  });

  it('who has drawn what and the circle, before the reveal', () => {
    const table = voting();
    table.answer('p2', (card(table, 'p2').own! + 1) % 4);
    expect(card(table, 'p1')).toMatchObject({ mine: null, outcome: null, points: null, answered: { count: 1, total: 4 } });
    const { own: _own, ...first } = card(table, 'p1');
    const { own: _other, ...last } = card(table, 'p4');
    expect(first).toEqual(last);
    for (const id of [...table.ids, null]) expect(JSON.stringify(table.view(id))).not.toMatch(/circle|shifts|authorId/);
    // Now everybody may see every drawing.
    for (const { drawings } of first.portraits!) for (const id of drawings) expect(table.drawing(id, 'p3')).not.toBeNull();
  });

  it('the votes, if they are anonymous: only their number', () => {
    const table = voting(4, { anonymous: true });
    table.answerAll();
    expect(card(table).outcome).toMatchObject({ votes: null, counts: { length: 4 } });
  });
});

describe('somebody leaves', () => {
  it('while the photos are taken: the others go on, with the animal instead', () => {
    const table = posing(5);
    table.photo('p5', 'gone');
    table.leave('p5');
    expect(table.photos).toEqual([]);
    for (const id of table.ids) table.photo(id, `photo of ${id}`);
    expect(card(table)).toMatchObject({ stage: 'drawing', answered: { total: 4 } });
    for (const id of table.ids) expect(card(table, id).portrait!.photo).toBe(ownerFor(table, id) === 'p5' ? null : `photo of ${ownerFor(table, id)}`);
  });

  it('while they draw: nobody waits for them, their photo is gone, their earlier drawing stays', () => {
    const table = drawing(5);
    const hatOn = ownerFor(table, 'p5');
    drawAll(table);
    drawAll(table, ['p1', 'p2', 'p3', 'p4']);
    table.leave('p5');
    expect(card(table).pass).toBe('background');
    expect(table.photos).not.toContain('photo of p5');
    drawAll(table);
    const { portraits } = card(table);
    expect(portraits).toHaveLength(5);
    expect(portraits!.find(({ ownerId }) => ownerId === 'p5')!.photo).toBeNull();
    for (const id of table.ids) table.answer(id, portraits!.findIndex(({ ownerId }) => ownerId === hatOn));
    expect(card(table).outcome!.authors).toContain('p5');
  });

  it('while they vote: their vote does not count', () => {
    const table = voting(5);
    table.answer('p5', (card(table, 'p5').own! + 1) % 5);
    table.leave('p5');
    expect(card(table).answered).toEqual({ count: 0, total: 4 });
  });

  it('a lost phone is waited for while it may be taking a photo, then as always', () => {
    const table = posing();
    for (const id of ['p1', 'p2', 'p3']) table.photo(id, id);
    table.drop('p4');
    table.wait(40_000);
    expect(card(table).stage).toBe('photo');
    table.comeBack('p4');
    table.photo('p4', 'p4');
    table.drop('p4');
    drawAll(table, ['p1', 'p2', 'p3']);
    table.wait(16_000);
    expect(card(table).pass).toBe('pet');
  });
});

describe('the portraits in the results', () => {
  function over(players = 4): Table {
    const table = voting(players);
    table.finish();
    expect(table.view().phase).toBe('results');
    return table;
  }

  it('are there with their photos and drawings, until the lobby', () => {
    const table = over();
    const { portraits } = table.view('p3').game.results!;
    expect(table.photos.toSorted()).toEqual(table.ids.map((id) => `photo of ${id}`));
    for (const { drawings } of portraits) for (const id of drawings) expect(table.drawing(id, 'p3')).not.toBeNull();
    expect(JSON.stringify(portraits)).not.toContain('AAAA');
    table.send('p1', { type: 'toLobby' });
    expect(table.photos).toEqual([]);
    expect(table.drawing(portraits[0]!.drawings[0]!)).toBeNull();
  });

  it('or until the next trip', () => {
    const table = over();
    expect(table.start()).toBe('ok');
    expect(table.photos).toEqual([]);
  });

  it('whoever leaves takes their photo along', () => {
    const table = over();
    table.leave('p2');
    expect(table.photos).not.toContain('photo of p2');
    expect(table.view().game.results!.portraits.find(({ ownerId }) => ownerId === 'p2')).toMatchObject({ photo: null, drawings: { length: 3 } });
  });

  it('a trip that ends too early keeps them only if they are finished', () => {
    const drawn = voting(3);
    drawn.leave('p3');
    expect(drawn.view().game.results).toMatchObject({ early: true, portraits: { length: 3 } });
    const halfway = drawing(3);
    halfway.leave('p3');
    expect(halfway.view().game.results).toMatchObject({ early: true, portraits: [] });
    expect(halfway.photos).toEqual([]);
  });
});
