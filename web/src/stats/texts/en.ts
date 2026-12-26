import { MIN_SAMPLE } from '@party/shared';
import { countEn } from '../../i18n/plural';
import type { StatsTexts } from './ru';

export const en: StatsTexts = {
  title: 'Statistics',
  back: (code) => `← To room ${code}`,
  counting: 'Counting… ⏳',
  notFound: (code) => `No group has the code ${code}: it was deleted, or the code is wrong.`,
  offline: 'The server didn’t answer — reload the page a bit later.',
  noRounds: 'No rounds yet',
  noRoundsAbout: (code) =>
    `Play at least one round in room ${code} and see here who is the best spy, who finds the spy and who gets asked the most.`,
  play: 'Play',
  summary: 'Summary',
  roundsPlayed: (n) => (n === 1 ? 'round played' : 'rounds played'),
  spyWins: 'won by the spy',
  outOf: (part, all) => `${part} of ${all}`,
  spies: {
    title: 'Best spies',
    about: 'How often a player wins as the spy.',
    need: `at least ${countEn(MIN_SAMPLE, 'round')} as the spy needed`,
  },
  detectives: {
    title: 'Best detectives',
    about: 'What share of a civilian’s votes hit the real spy.',
    need: `at least ${countEn(MIN_SAMPLE, 'vote')} as a civilian needed`,
  },
  suspects: {
    title: 'Under suspicion',
    about: 'Votes against a player per round, on average.',
    need: `at least ${countEn(MIN_SAMPLE, 'round')} needed`,
    detail: (votes, rounds) => `${countEn(votes, 'vote')} in ${countEn(rounds, 'round')}`,
  },
  items: {
    title: 'Hard and easy',
    about: 'How often the spy wins with this location or word.',
    need: `each must be played at least ${countEn(MIN_SAMPLE, 'time')}`,
    forSpy: 'Easiest for the spy',
    forCivilians: 'Easiest for the civilians',
    word: (item) => `${item} (word)`,
  },
  asked: {
    title: 'Who gets asked',
    about: 'How many questions a player got, and what share of all that is.',
    detail: (n) => countEn(n, 'time'),
  },
  notEnough: 'Not enough data yet',
};
