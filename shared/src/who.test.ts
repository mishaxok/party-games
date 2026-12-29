import { describe, expect, it } from 'vitest';
import { chosenSpecialCards, specialCards, WHO_LENGTHS, WHO_STOPS } from './who.js';

const all = { jokes: true, whose: true, heroTruth: true, facts: true };

describe('the special cards of a trip', () => {
  it('one for every stop, for three players without "whose fact is it"', () => {
    for (const length of WHO_LENGTHS) {
      for (const players of [3, 4, 10]) {
        expect(specialCards(length, players)).toHaveLength(WHO_STOPS[length]);
        expect(chosenSpecialCards({ ...all, length }, players)).toEqual(specialCards(length, players));
      }
      expect(specialCards(length, 3)).not.toContain('whose');
    }
  });

  it('instead of one turned off comes the next allowed one, after the last the first', () => {
    const normal = { ...all, length: 'normal' } as const;
    expect(chosenSpecialCards({ ...normal, whose: false }, 4)).toEqual(['truthHero', 'truthHero', 'quip', 'truthWorld']);
    expect(chosenSpecialCards({ ...normal, heroTruth: false, jokes: false }, 4)).toEqual(['whose', 'truthWorld', 'truthWorld', 'truthWorld']);
    expect(chosenSpecialCards({ ...normal, facts: false }, 4)).toEqual(['whose', 'truthHero', 'quip', 'whose']);
  });

  it('none if all of this trip are off, whatever the others are', () => {
    // A short trip of four has only "whose fact is it" and jokes.
    expect(chosenSpecialCards({ ...all, length: 'short', whose: false, jokes: false }, 4)).toEqual([null, null]);
  });
});
