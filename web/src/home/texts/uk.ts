import { count } from '../../i18n/plural';
import type { HomeTexts } from './ru';

const PLAYERS = ['гравець', 'гравці', 'гравців'] as const;
const MINUTES = ['хвилина', 'хвилини', 'хвилин'] as const;

export const uk: HomeTexts = {
  title: 'Ігри для компанії',
  about: 'Усі заходять з телефонів за кодом. Нічого завантажувати не треба.',

  inRoom: (code) => `Ти в кімнаті ${code}`,
  back: 'Повернутися',

  code: 'Код кімнати',
  join: 'Увійти',
  badCode: 'Код — це 4 латинські літери, наприклад ABCD',

  games: 'Ігри',
  play: 'Грати',
  players: (min, max) => `${min}–${count(max, PLAYERS)}`,
  packs: 'Власні паки',
  spy: {
    line: 'Усі знають слово, крім одного. Вирахуйте, хто блефує',
    time: (min, max) => `раунд ${min}–${count(max, MINUTES)}`,
    inside: ['Наживо або онлайн', 'Власні паки'],
    hold: 'Потримай',
  },
  who: {
    line: 'Питання одне про одного, дуелі жартів і брехня, у яку всі вірять',
    time: (min, max) => `${min}–${count(max, MINUTES)}`,
    question: 'Хто з нас загубиться в супермаркеті?',
    forTwo: (programs) => `Удвох: ${programs.map((name) => `«${name}»`).join(' і ')}`,
  },

  author: {
    hello: 'Привіт, я Михайло Пересипкін',
    about: 'Вивчаю DevOps і веброзробку. Цей сайт я зробив, щоб грати з друзями, і він працює на ноутбуці в мене вдома.',
    source: 'Вихідний код',
    howItWorks: 'Як усе влаштовано',
  },
};
