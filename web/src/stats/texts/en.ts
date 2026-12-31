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
  games: 'Game',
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
  who: {
    noTrips: 'No games yet',
    noTripsAbout: (code) => `Play at least one game in room ${code} and see here the titles and who knows whom best.`,
    tripsPlayed: (n) => (n === 1 ? 'game played' : 'games played'),
    titlesGiven: (n) => (n === 1 ? 'title won' : 'titles won'),
    titles: {
      title: 'Titles of all time',
      about: 'Titles are given at the end of a game. “In sync” and games cut short have none.',
      detail: (trips) => countEn(trips, 'game'),
    },
    knowing: {
      title: 'Who knows whom best',
      about: 'Ann → Bob: how often Ann guesses Bob’s answers and facts. Games with anonymous votes don’t count.',
      need: (n) => `at least ${countEn(n, 'guess', 'guesses')} about one person needed`,
      showAll: (n) => `Show all: ${n}`,
    },
  },
  notEnough: 'Not enough data yet',
};
