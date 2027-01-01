import { describe, expect, it } from 'vitest';
import { PLAIN_WARP, WHO_NO_PHOTO, type WhoSettings, type WhoWarpCard } from '@party/shared';
import { photoPoints } from './scoring.js';
import { content, PLAIN, Table, warpBy } from './table.fixture.js';

/** At the first stop, before the others: the camera itself is off. */
function posing(players = 4, settings: Partial<WhoSettings> = {}): Table {
  const table = new Table(players, { ...PLAIN, final: false, ...settings });
  expect(table.start()).toBe('ok');
  table.trip.plan[0]!.cards.unshift({ type: 'warp', id: 'first.warp' });
  table.next();
  expect(table.trip.current!.card.type).toBe('warp');
  return table;
}
const card = (table: Table, id: string | null = 'p1') => table.view(id).game.trip!.card as WhoWarpCard;
const warpOf = (id: string) => warpBy(Number(id.slice(1)));
const draft = (table: Table, id: string, texts: unknown) => table.send(id, { type: 'draft', step: table.trip.step.id, texts });

function warping(players?: number, settings?: Partial<WhoSettings>): Table {
  const table = posing(players, settings);
  for (const id of table.ids) expect(table.photo(id, `photo-${id}`)).toBe('ok');
  return table;
}
function voting(players?: number, settings?: Partial<WhoSettings>): Table {
  const table = warping(players, settings);
  for (const id of table.ids) expect(table.answer(id, warpOf(id))).toBe('ok');
  return table;
}

describe('"stretch your face"', () => {
  it('the photos, the faces, the votes, the points', () => {
    const table = posing();
    expect(content.warp.map(({ text }) => text)).toContain(card(table).text);
    expect(table.view().game.trip!.step).toMatchObject({ kind: 'choice', durationMs: 45_000 });
    expect(card(table)).toMatchObject({ stage: 'photo', selfie: { photo: null, skipped: false }, entry: null, faces: null, joker: null, swapUntil: null, answered: { count: 0, total: 4 } });
    expect(table.answer('p4', WHO_NO_PHOTO)).toBe('ok');
    expect(card(table, 'p4').selfie).toEqual({ photo: null, skipped: true });
    for (const id of ['p1', 'p2', 'p3']) expect(table.photo(id, `photo-${id}`)).toBe('ok');

    expect(table.view().game.trip!.step).toMatchObject({ kind: 'choice', durationMs: 60_000 });
    expect(card(table)).toMatchObject({ stage: 'warping', selfie: null, photo: 'photo-p1', entry: { warp: PLAIN_WARP, ready: false } });
    expect(card(table, 'p4')).toMatchObject({ photo: null, entry: { warp: PLAIN_WARP } });
    expect(table.photo('p4', 'late')).toBe('INVALID_ACTION');
    for (const wrong of [PLAIN_WARP, '', 'AAAA', WHO_NO_PHOTO, 0, [], [[0, 0, 'AAAA']]]) expect(table.answer('p1', wrong as string)).toBe('INVALID_ANSWER');
    for (const id of table.ids) expect(table.answer(id, warpOf(id))).toBe('ok');

    expect(table.view().game.trip!.step).toMatchObject({ kind: 'choice', durationMs: 30_000 });
    expect(card(table)).toMatchObject({ stage: 'voting', photo: null, entry: null, canVote: true, mine: null, outcome: null });
    const faces = card(table).faces!;
    expect(faces.map(({ authorId, photo }) => [authorId, photo])).toEqual([['p1', 'photo-p1'], ['p2', 'photo-p2'], ['p3', 'photo-p3'], ['p4', null]]);
    for (const { authorId, warp } of faces) expect(table.drawing(warp)).toBe(warpOf(authorId));
    for (const wrong of ['p1', 'p9', 1, null, 'constructor']) expect(table.answer('p1', wrong as string)).toBe('INVALID_ANSWER');
    for (const id of ['p1', 'p3', 'p4']) expect(table.answer(id, 'p2')).toBe('ok');
    expect(table.answer('p2', 'p4')).toBe('ok');

    expect(card(table).outcome).toEqual({ counts: { p1: 0, p2: 3, p3: 0, p4: 1 }, voted: true, votes: { p1: 'p2', p2: 'p4', p3: 'p2', p4: 'p2' } });
    expect(card(table).points).toEqual({ p1: 0, p2: photoPoints(3, 4, 4), p3: 0, p4: photoPoints(1, 4, 4) });
    table.next();
    expect(table.trip.current!.card.type).toBe('vote');
    expect(table.photos).toEqual([]);
    expect(table.drawing(faces[0]!.warp)).toBeNull();
  });

  it('the draft counts when the time is over, and is there after a reload; an untouched face does not', () => {
    const table = warping();
    expect(draft(table, 'p2', warpOf('p2'))).toBe('ok');
    expect(draft(table, 'p3', PLAIN_WARP)).toBe('ok');
    expect(draft(table, 'p3', 'AAAA')).toBe('INVALID_ANSWER');
    table.answer('p4', warpOf('p4'));
    // Back to the plain face after "ready": what was sent counts.
    expect(draft(table, 'p4', PLAIN_WARP)).toBe('ok');
    expect(card(table, 'p2').entry).toEqual({ warp: warpOf('p2'), ready: false });
    table.wait(60_000);
    expect(card(table).faces!.map(({ authorId }) => authorId)).toEqual(['p2', 'p4']);
    // The photos that nobody will see are not kept.
    expect(table.photos).toEqual(['photo-p2', 'photo-p4']);
    expect(draft(table, 'p2', warpOf('p2'))).toBe('INVALID_ANSWER');
  });

  it.each([0, 1])('with %i faces there is nothing to vote for and there are no points', (count) => {
    const table = warping();
    for (const id of table.ids.slice(0, count)) table.answer(id, warpOf(id));
    table.wait(60_000);
    expect(table.trip.step.kind).toBe('reveal');
    expect(card(table)).toMatchObject({ stage: 'voting', points: {}, faces: { length: count }, outcome: { voted: false, votes: {} } });
  });

  it('many faces take longer to look at', () => {
    expect(voting(9).view().game.trip!.step.durationMs).toBe(36_000);
  });
});

describe('nobody is told', () => {
  it('the photos and the faces of the others, before all are ready', () => {
    const table = posing();
    table.photo('p2', 'photo-p2');
    table.answer('p3', WHO_NO_PHOTO);
    for (const id of ['p1', 'p4', null]) {
      expect(JSON.stringify(table.view(id))).not.toContain('photo-p2');
      expect(JSON.stringify(table.view(id))).not.toContain('"skipped":true');
    }
    for (const id of ['p1', 'p4']) table.photo(id, `photo-${id}`);
    table.answer('p2', warpOf('p2'));
    const { seed } = table.trip.current!.card as unknown as { seed: string };
    for (const id of ['p1', 'p3', 'p4', null]) {
      const seen = JSON.stringify(table.view(id));
      for (const secret of ['photo-p2', warpOf('p2'), seed]) expect(seen).not.toContain(secret);
    }
    for (let i = 0; i < 4; i++) expect(table.drawing(`${seed}-${i}`)).toBeNull();
  });

  it('who has voted for whom: before the reveal, and never if the votes are anonymous', () => {
    const table = voting(4, { anonymous: true });
    table.answer('p2', 'p3');
    expect(card(table, 'p1')).toMatchObject({ mine: null, outcome: null, points: null, answered: { count: 1, total: 4 } });
    table.answerAll();
    expect(card(table).outcome).toMatchObject({ votes: null, voted: true });
  });
});

describe('somebody leaves', () => {
  it('while the faces are made: nobody waits for them', () => {
    const table = warping();
    for (const id of ['p1', 'p2', 'p3']) table.answer(id, warpOf(id));
    table.leave('p4');
    expect(card(table)).toMatchObject({ stage: 'voting', faces: { length: 3 } });
    expect(table.photos).not.toContain('photo-p4');
  });

  it('during the vote: their face is gone, and whoever chose it chooses again', () => {
    const table = voting();
    table.answer('p1', 'p4');
    table.answer('p2', 'p3');
    table.leave('p4');
    expect(card(table)).toMatchObject({ mine: null, faces: { length: 3 }, answered: { count: 1, total: 3 } });
    expect(table.photos).toEqual(['photo-p1', 'photo-p2', 'photo-p3']);
  });

  it('after the reveal: only the photo is gone', () => {
    const table = voting();
    for (const id of table.ids) table.answer(id, id === 'p4' ? 'p1' : 'p4');
    const points = card(table).points;
    table.leave('p4');
    expect(card(table).faces!.at(-1)).toMatchObject({ authorId: 'p4', photo: null });
    expect(card(table).points).toEqual(points);
    expect(table.photos).not.toContain('photo-p4');
  });
});

it('whoever is in the camera is waited for till the time is over, whoever stretches a face as always', () => {
  const table = posing();
  for (const id of ['p1', 'p2', 'p3']) table.photo(id, `photo-${id}`);
  table.drop('p4');
  table.wait(40_000);
  expect(card(table).stage).toBe('photo');
  table.wait(5_000);
  expect(card(table).stage).toBe('warping');
  for (const id of ['p1', 'p2', 'p3']) table.answer(id, warpOf(id));
  table.wait(16_000);
  expect(card(table).stage).toBe('voting');
});

it('a trip deals it after the other cards with a camera', () => {
  const table = new Table(4, { ...PLAIN, camera: true, final: false });
  table.room.game.memory.seenCards.push('mimic.1', 'doodle.1');
  table.start();
  table.toCard('warp');
  expect(content.warp.map(({ text }) => text)).toContain(card(table).text);
  table.finish();
});
