import { describe, expect, it } from 'vitest';
import { WHO_AVATARS } from '@party/shared';
import { Table } from './table.fixture.js';

const avatars = (table: Table) => table.view(null).game.avatars;
const areDifferent = (table: Table) => new Set(Object.values(avatars(table))).size === Object.keys(avatars(table)).length;

describe('the animals of the players', () => {
  it('everybody has one, all different, whoever looks', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const table = new Table(10, {}, seed);
      expect(Object.keys(avatars(table)).sort()).toEqual([...table.ids].sort());
      expect(areDifferent(table)).toBe(true);
      expect(table.view('p2').game.avatars).toEqual(avatars(table));
    }
    expect(new Set(WHO_AVATARS).size).toBe(WHO_AVATARS.length);
  });

  it('stay the same on the way, after a lost connection and on the next trip', () => {
    const table = new Table(4, { length: 'short' });
    const before = avatars(table);
    table.start();
    table.drop('p3');
    table.comeBack('p3');
    table.finish();
    expect(avatars(table)).toEqual(before);
    table.start();
    expect(avatars(table)).toEqual(before);
  });

  it('whoever leaves the trip is still seen in its answers; the animal is free on the next one', () => {
    const table = new Table(5, { length: 'short' });
    table.start();
    table.leave('p5');
    expect(avatars(table)).toHaveProperty('p5');
    table.finish();
    table.join('p6');
    expect(areDifferent(table)).toBe(true);
    table.start();
    expect(Object.keys(avatars(table)).sort()).toEqual(['p1', 'p2', 'p3', 'p4', 'p6']);
  });

  it('there are enough however many come and go, in the lobby and on the results', () => {
    const table = new Table(4, { length: 'short' });
    const comeAndGo = (from: number) => {
      for (let i = from; i < from + 60; i++) {
        table.join(`x${i}`);
        const here = table.ids.map((id) => avatars(table)[id]);
        expect(here).not.toContain(undefined);
        expect(new Set(here).size).toBe(here.length);
        table.leave(`x${i}`);
      }
    };
    comeAndGo(0);
    expect(Object.keys(avatars(table))).toHaveLength(4);
    table.start();
    table.finish();
    comeAndGo(100);
  });
});

it('whoever leaves from the results keeps their animal there: the table still has them', () => {
  const table = new Table(4, { length: 'short' });
  table.start();
  table.finish();
  const { avatars } = table.view().game;
  table.leave('p4');
  expect(table.view().game.avatars).toEqual(avatars);
  expect(table.view().game.results!.titles.p4).toBeDefined();
  expect(table.send('p1', { type: 'toLobby' })).toBe('ok');
});
