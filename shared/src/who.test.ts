import { describe, expect, it } from 'vitest';
import { CAMERA_CARDS, cameraStops, chosenSpecialCards, specialCards, WHO_LENGTHS, WHO_STOPS } from './who.js';

const all = { jokes: true, whose: true, heroTruth: true, facts: true, remix: true, context: true, level: 1 } as const;

describe('the special cards of a trip', () => {
  it('one for every stop, for three players without "whose fact is it"', () => {
    for (const length of WHO_LENGTHS) {
      for (const players of [3, 4, 10]) {
        expect(specialCards({ length, level: 1 }, players)).toHaveLength(WHO_STOPS[length]);
        expect(chosenSpecialCards({ ...all, length }, players)).toEqual(specialCards({ length, level: 1 }, players));
      }
      for (const card of ['whose', 'remix', 'context']) expect(specialCards({ length, level: 1 }, 3)).not.toContain(card);
    }
  });

  it('instead of one turned off comes the next allowed one, after the last the first', () => {
    const normal = { ...all, length: 'normal' } as const;
    expect(chosenSpecialCards({ ...normal, whose: false }, 4)).toEqual(['truthHero', 'truthHero', 'quip', 'truthWorld']);
    expect(chosenSpecialCards({ ...normal, heroTruth: false, jokes: false }, 4)).toEqual(['whose', 'truthWorld', 'truthWorld', 'truthWorld']);
    expect(chosenSpecialCards({ ...normal, facts: false }, 4)).toEqual(['whose', 'truthHero', 'quip', 'whose']);
  });

  it('"in other people\'s words": once, on a long trip', () => {
    expect(WHO_LENGTHS.filter((length) => specialCards({ length, level: 1 }, 4).includes('remix'))).toEqual(['long']);
    expect(chosenSpecialCards({ ...all, length: 'long' }, 4)[4]).toBe('remix');
    expect(chosenSpecialCards({ ...all, length: 'long', remix: false }, 4)[4]).toBe('context');
  });

  it('"out of context": the last of a long trip, but not with parents', () => {
    expect(WHO_LENGTHS.filter((length) => specialCards({ length, level: 1 }, 4).includes('context'))).toEqual(['long']);
    expect(chosenSpecialCards({ ...all, length: 'long' }, 4)[5]).toBe('context');
    expect(chosenSpecialCards({ ...all, length: 'long', level: 0 }, 4)[5]).toBe('truthHero');
    expect(chosenSpecialCards({ ...all, length: 'long', context: false }, 4)[5]).toBe('whose');
  });

  it('the camera is for one card of a normal trip and for both of a long one, unless it is off', () => {
    expect(WHO_LENGTHS.map((length) => cameraStops({ length, camera: true }))).toEqual([[], [1], [1, 3]]);
    expect(WHO_LENGTHS.map((length) => cameraStops({ length, camera: false }))).toEqual([[], [], []]);
    for (const length of WHO_LENGTHS) expect(cameraStops({ length, camera: true }).length).toBeLessThanOrEqual(CAMERA_CARDS.length);
  });

  it('none if all of this trip are off, whatever the others are', () => {
    // A short trip of four has only "whose fact is it" and jokes.
    expect(chosenSpecialCards({ ...all, length: 'short', whose: false, jokes: false }, 4)).toEqual([null, null]);
  });
});
