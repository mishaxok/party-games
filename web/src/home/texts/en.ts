import type { HomeTexts } from './ru';

export const en: HomeTexts = {
  title: 'Party games for friends',
  about: 'Everyone joins from their own phone with a code. Nothing to download.',

  inRoom: (code) => `You are in room ${code}`,
  back: 'Go back',

  code: 'Room code',
  join: 'Join',
  badCode: 'A code is 4 Latin letters, like ABCD',

  games: 'Games',
  play: 'Play',
  players: (min, max) => `${min}–${max} players`,
  packs: 'Your own packs',
  spy: {
    line: 'Everyone knows the word except one of you. Find out who is bluffing',
    time: (min, max) => `${min}–${max} minute rounds`,
    inside: ['In one room or online', 'Your own packs'],
    hold: 'Hold me',
  },
  who: {
    line: 'Questions about each other, joke duels and lies that everyone believes',
    time: (min, max) => `${min}–${max} minutes`,
    question: 'Who of us would get lost in a supermarket?',
    forTwo: (programs) => `For two: ${programs.map((name) => `“${name}”`).join(' and ')}`,
  },

  author: {
    hello: 'Hi, I’m Mykhailo Peresypkin',
    about: 'I’m learning DevOps and web development. I built this site to play with my friends, and it runs on a laptop at my home.',
    source: 'Source code',
    howItWorks: 'How it all works',
  },
};
