import { describe, expect, it } from 'vitest';
import { WHO_NO_PHOTO, type WhoMimicCard, type WhoSettings } from '@party/shared';
import { photoPoints } from './scoring.js';
import { content, PLAIN, Table } from './table.fixture.js';

/** At the first stop, before the others: the camera itself is off. */
function snapping(players = 4, settings: Partial<WhoSettings> = {}): Table {
  const table = new Table(players, { ...PLAIN, final: false, ...settings });
  expect(table.start()).toBe('ok');
  table.trip.plan[0]!.cards.unshift({ type: 'mimic', id: 'first.mimic' });
  table.next();
  expect(table.trip.current!.card.type).toBe('mimic');
  return table;
}
const card = (table: Table, id: string | null = 'p1') => table.view(id).game.trip!.card as WhoMimicCard;
const photoOf = (id: string) => `photo-of-${id}`;
const snap = (table: Table, ...ids: string[]) => ids.forEach((id) => expect(table.photo(id, photoOf(id))).toBe('ok'));

/** p1…p4 with a photo each, nobody has voted yet. */
function voting(settings: Partial<WhoSettings> = {}): Table {
  const table = snapping(4, settings);
  snap(table, ...table.ids);
  return table;
}

describe('points of a photo', () => {
  it('are its share of the votes, so many times as there are photos, up to a limit', () => {
    expect(photoPoints(1, 4, 4)).toBe(750);
    expect(photoPoints(2, 4, 4)).toBe(1500);
    expect(photoPoints(9, 10, 10)).toBe(2250);
    expect(photoPoints(0, 4, 4)).toBe(0);
    expect(photoPoints(0, 0, 4)).toBe(0);
  });
});

describe('"make this face"', () => {
  it('the photos, the votes, the points', () => {
    const table = snapping(4);
    const { text, emoji } = card(table);
    expect(content.mimic).toContainEqual(expect.objectContaining({ text, emoji }));
    expect(table.view().game.trip!.step).toMatchObject({ kind: 'choice', durationMs: 60_000 });
    expect(card(table)).toMatchObject({ joker: null, swapUntil: null, pictures: null, outcome: null, entry: { photo: null, skipped: false } });
    snap(table, 'p3', 'p1', 'p2');
    expect(card(table)).toMatchObject({ entry: { photo: 'photo-of-p1' }, answered: { count: 3, total: 4 } });
    expect(table.answer('p4', WHO_NO_PHOTO)).toBe('ok');

    expect(table.view().game.trip!.step).toMatchObject({ kind: 'choice', durationMs: 30_000 });
    expect(card(table)).toMatchObject({ text, entry: null, canVote: true, mine: null, outcome: null });
    expect(card(table).pictures).toEqual(['p1', 'p2', 'p3'].map((id) => ({ authorId: id, photo: photoOf(id) })));
    for (const wrong of ['p1', 'p4', 'nobody', 0, WHO_NO_PHOTO, null]) expect(table.answer('p1', wrong as string)).toBe('INVALID_ANSWER');
    for (const [voter, author] of [['p1', 'p2'], ['p2', 'p3'], ['p3', 'p2'], ['p4', 'p2']] as const) expect(table.answer(voter, author)).toBe('ok');

    expect(card(table).outcome).toEqual({ counts: { p1: 0, p2: 3, p3: 1 }, voted: true, votes: { p1: 'p2', p2: 'p3', p3: 'p2', p4: 'p2' } });
    expect(card(table).points).toEqual({ p1: 0, p2: photoPoints(3, 4, 3), p3: photoPoints(1, 4, 3) });
    expect(table.trip.scores).toMatchObject({ p2: photoPoints(3, 4, 3) });
    table.next();
    expect(table.trip.current!.card.type).toBe('vote');
  });

  it('while the photos are taken nobody is told of the photo of another, or who has none', () => {
    const table = snapping();
    snap(table, 'p2');
    table.answer('p3', WHO_NO_PHOTO);
    for (const id of ['p1', 'p3', 'p4', null]) expect(JSON.stringify(table.view(id))).not.toContain(photoOf('p2'));
    expect(card(table, 'p1')).toEqual(card(table, 'p4'));
    expect(card(table, 'p3').entry).toEqual({ photo: null, skipped: true });
  });

  it('before the reveal nobody is told the votes', () => {
    const table = voting();
    table.answer('p2', 'p3');
    expect(card(table, 'p2').mine).toBe('p3');
    expect(card(table, 'p1')).toMatchObject({ mine: null, outcome: null, points: null, answered: { count: 1, total: 4 } });
  });

  it('with anonymous votes only their number is told', () => {
    const table = voting({ anonymous: true });
    table.answerAll();
    expect(card(table).outcome).toMatchObject({ votes: null, voted: true });
  });

  it('a photo can be taken anew, or taken back, and one can change their mind', () => {
    const table = snapping();
    snap(table, 'p1');
    expect(table.photo('p1', 'better')).toBe('ok');
    expect(table.photos).toEqual(['better']);
    expect(table.answer('p1', WHO_NO_PHOTO)).toBe('ok');
    expect(table.photos).toEqual([]);
    expect(table.photo('p1', 'after all')).toBe('ok');
    expect(card(table).entry).toEqual({ photo: 'after all', skipped: false });
  });

  it.each([0, 1])('with %i photos there is nothing to vote for and there are no points', (count) => {
    const table = snapping();
    snap(table, ...table.ids.slice(0, count));
    table.wait(60_000);
    expect(table.trip.step.kind).toBe('reveal');
    expect(card(table).pictures).toHaveLength(count);
    expect(card(table).outcome).toMatchObject({ voted: false, votes: {} });
    expect(card(table).points).toEqual({});
  });

  it('a photo is taken only when the card waits for it', () => {
    const lobby = new Table(4, PLAIN);
    expect(lobby.photo('p1', 'x')).toBe('NO_GAME');
    const table = voting();
    expect(table.photo('p1', 'late')).toBe('INVALID_ACTION');
    table.answerAll();
    expect(table.photo('p1', 'late')).toBe('STEP_OVER');
    table.next();
    expect(table.photo('p1', 'late')).toBe('INVALID_ACTION'); // a card without photos
  });
});

describe('the photos are kept', () => {
  it('until the card is over', () => {
    const table = voting();
    expect(table.photos).toHaveLength(4);
    table.answerAll();
    expect(table.trip.step.kind).toBe('reveal');
    expect(table.photos).toHaveLength(4);
    table.next();
    expect(table.photos).toEqual([]);
  });

  it('until the trip is over', () => {
    const table = snapping(3);
    snap(table, 'p1', 'p2');
    table.leave('p3');
    expect(table.room.game.state!.phase).toBe('results');
    expect(table.photos).toEqual([]);
  });

  it('until their author leaves: while they are taken, on the vote, on the reveal', () => {
    const taking = snapping(5);
    snap(taking, 'p1', 'p2');
    taking.leave('p2');
    expect(taking.photos).toEqual(['photo-of-p1']);

    const table = voting();
    table.answer('p1', 'p2');
    table.answer('p3', 'p4');
    table.leave('p2');
    expect(table.photos).toEqual(['p1', 'p3', 'p4'].map(photoOf));
    expect(card(table)).toMatchObject({ mine: null, answered: { count: 1, total: 3 } }); // p1 chooses again
    table.answerAll();
    const { counts } = card(table).outcome!;
    const scores = table.trip.scores;

    const shown = voting();
    shown.answerAll();
    const before = card(shown);
    shown.leave('p2');
    expect(shown.photos).toEqual(['p1', 'p3', 'p4'].map(photoOf));
    expect(card(shown)).toMatchObject({ outcome: before.outcome, points: before.points });
    expect(card(shown).pictures).toContainEqual({ authorId: 'p2', photo: null });
    expect(Object.keys(counts)).toEqual(['p1', 'p3', 'p4']);
    expect(Object.keys(scores)).not.toContain('p2');
  });

  it('and the vote is over when only one is left', () => {
    const table = snapping(4);
    snap(table, 'p1', 'p2');
    for (const id of ['p3', 'p4']) table.answer(id, WHO_NO_PHOTO);
    table.answer('p3', 'p1');
    table.leave('p2');
    expect(table.trip.step.kind).toBe('reveal');
    expect(card(table)).toMatchObject({ points: {}, outcome: { voted: false, votes: {} } });
  });
});

describe('the camera is another app', () => {
  it('phones that are gone meanwhile are waited for till the time is over', () => {
    const table = snapping(4);
    snap(table, 'p1', 'p2', 'p3');
    table.drop('p4');
    table.wait(50_000);
    expect(card(table).entry).not.toBeNull();
    table.comeBack('p4');
    snap(table, 'p4');
    expect(card(table).pictures).toHaveLength(4);
  });

  it('and the trip does not end because of them, even at a calm pace', () => {
    const table = snapping(3, { pace: 'calm' });
    for (const id of ['p2', 'p3']) table.drop(id);
    table.wait(85_000);
    expect(table.view().game.trip).toMatchObject({ endsWithoutPlayersAt: null, step: { kind: 'choice' } });
    table.wait(5_000);
    expect(table.trip.step.kind).toBe('reveal');
    // Now it is as always.
    expect(table.view().game.trip!.endsWithoutPlayersAt).not.toBeNull();
    table.wait(60_000);
    expect(table.room.game.state!.phase).toBe('results');
  });

  it('on the vote a lost phone is waited for as always', () => {
    const table = voting();
    table.drop('p4');
    for (const id of ['p1', 'p2', 'p3']) table.answer(id, 'p4');
    table.wait(16_000);
    expect(table.trip.step.kind).toBe('reveal');
  });
});

it('a trip deals it a situation the room has not seen, and the host can turn the camera off', () => {
  const table = new Table(4, { ...PLAIN, camera: true, length: 'long' });
  table.start();
  table.toCard('mimic');
  expect(content.mimic.map(({ text }) => text)).toContain(card(table).text);
  expect([1, 3]).toContain(table.trip.position.stop);
  table.finish();

  const other = new Table(4, { ...PLAIN });
  other.start();
  expect(other.trip.plan.flatMap(({ cards }) => cards).map(({ type }) => type)).not.toEqual(expect.arrayContaining([expect.stringMatching(/mimic|doodle|warp/)]));
  expect(other.change({ camera: 'yes' })).not.toBe('ok');
});
