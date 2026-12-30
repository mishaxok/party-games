import { count } from '../../i18n/plural';

const PLAYERS = ['игрок', 'игрока', 'игроков'] as const;
const MINUTES = ['минута', 'минуты', 'минут'] as const;

export const ru = {
  title: 'Игры для компании',
  about: 'Все заходят с телефонов по коду. Ничего скачивать не надо.',

  inRoom: (code: string) => `Ты в комнате ${code}`,
  back: 'Вернуться',

  code: 'Код комнаты',
  join: 'Войти',
  badCode: 'Код — это 4 латинские буквы, например ABCD',

  games: 'Игры',
  play: 'Играть',
  players: (min: number, max: number) => `${min}–${count(max, PLAYERS)}`,
  packs: 'Свои паки',
  spy: {
    line: 'Все знают слово, кроме одного. Вычислите, кто блефует',
    time: (min: number, max: number) => `раунд ${min}–${count(max, MINUTES)}`,
    inside: ['Вживую или онлайн', 'Свои паки'],
    /** On the covered card: it opens while it is held. */
    hold: 'Подержи',
  },
  who: {
    line: 'Вопросы друг о друге, дуэли шуток и враньё, в которое все верят',
    time: (min: number, max: number) => `${min}–${count(max, MINUTES)}`,
    /** Like the game's questions, but not one of them: those never leave the server (e2e/content-secrets.spec.ts). */
    question: 'Кто из нас потеряется в супермаркете?',
    /** The programs two players can choose, by their names in the game. */
    forTwo: (programs: string[]) => `Вдвоём: ${programs.map((name) => `«${name}»`).join(' и ')}`,
  },

  author: {
    hello: 'Привет, я Миша Пересыпкин',
    about: 'Учусь DevOps и веб-разработке. Этот сайт я сделал, чтобы играть с друзьями, и он работает на ноутбуке у меня дома.',
    source: 'Исходный код',
    howItWorks: 'Как всё устроено',
  },
};

export type HomeTexts = typeof ru;
