import type { WhoErrorCode, WhoLength, WhoLevel, WhoPace, WhoTheme } from '@party/shared';
import { count, type NumberText } from '../../../i18n/plural';

const STOPS = ['остановка', 'остановки', 'остановок'] as const;
const CARDS = ['вопрос', 'вопроса', 'вопросов'] as const;

export const ru = {
  start: 'Поехали!',
  startNew: 'Новая поездка',
  ready: 'Все в сборе? Можно ехать',
  waitHost: 'Ждём, пока хост начнёт поездку',
  /** The questions are only in Russian: shown to those who read the site in another language. */
  questionsLanguage: 'Вопросы пока только на русском',

  settings: {
    length: 'Длина',
    lengths: { short: 'Короткая', normal: 'Обычная', long: 'Длинная' } satisfies Record<WhoLength, string>,
    stops: (n: number) => count(n, STOPS),
    level: 'Кто за столом',
    levels: { 0: 'С родителями', 1: 'С друзьями', 2: '18+' } satisfies Record<WhoLevel, string>,
    levelHint: {
      0: 'Без бывших, вечеринок и острых шуток.',
      1: 'Ирония, свидания, работа, деньги и неловкие ситуации.',
      2: 'Бывшие, вечеринки и сообщения в три ночи. Каждый подтверждает, что ему есть 18.',
    } satisfies Record<WhoLevel, string>,
    pace: 'Темп',
    paces: { calm: 'Спокойно', normal: 'Обычно', fast: 'Быстро' } satisfies Record<WhoPace, string>,
    paceHint: 'Сколько времени даётся на ответ.',
    votes: 'Голоса',
    votesNames: { open: 'Открытые', anonymous: 'Анонимные' },
    votesHint: { open: 'При раскрытии видно, кто за кого голосовал.', anonymous: 'Видно только, сколько голосов у каждого.' },
    themes: 'Темы',
    themeNames: {
      travel: 'Путешествия',
      love: 'Любовь',
      internet: 'Интернет',
      home: 'Быт',
      work: 'Работа и учёба',
      family: 'Семья',
      money: 'Деньги',
      nostalgia: 'Ностальгия',
      tech: 'Технологии',
      health: 'Спорт',
      party: 'Вечеринка',
    } satisfies Record<WhoTheme, string>,
    fewStops: (have: number, need: number) => `Тем мало: выбрано остановок — ${have}, а нужно ${need}`,
    fewHeroes: (heroes: number) => `Героев в такой поездке ${heroes}: хватит не на всех. Чтобы хватило, выбери длину побольше.`,
  },

  adults: {
    title: 'Уровень 18+',
    about: 'Начнём, когда согласятся все. Кто ещё не нажал кнопку, не видно никому.',
    confirm: 'Мне есть 18, играю',
    mine: 'Твоё согласие есть ✓',
    count: (confirmed: number, total: number) => `Подтвердили ${confirmed} из ${total}`,
  },

  game: {
    stop: (n: number, total: number) => `Остановка ${n} из ${total}`,
    card: (n: number, total: number) => `Вопрос ${n} из ${total}`,
    vote: 'Выбери имя. Себя тоже можно.',
    youAreHero: 'Этот вопрос о тебе. Отвечай честно: остальные угадывают.',
    guessHero: (name: string) => `Угадай, что выберет ${name}`,
    answered: (n: number, total: number) => `Ответили: ${n} из ${total}`,
    done: 'Готово, ждём остальных. Ответ можно поменять.',
    timeLeft: 'Осталось времени',
    joker: (left: number) => `Джокер ×2 · осталось ${left}`,
    jokerHint: 'Джокер удвоит очки за этот вопрос.',
    jokerWaits: 'Джокер выбран. Теперь выбери ответ.',
    jokerBack: 'Джокер вернулся к тебе',
    jokerWon: 'Джокер удвоил очки!',
    jokerLost: 'Джокер потрачен, а очков нет',
    points: (n: string) => `Твои очки: ${n}`,
    pointsLater: 'Голоса анонимные: очки покажем в таблице',
    double: 'Последняя остановка: очки ×2, а джокеры отдыхают',
    up: (n: number) => `Вверх на ${n}`,
    down: (n: number) => `Вниз на ${n}`,
    table: 'Таблица',
    swap: 'Другой вопрос',
    swapHint: 'Один раз за поездку. Никто не узнает, кто нажал.',
    swapped: 'Вопрос заменили — отвечаем заново',
    next: 'Дальше',
    waitNext: 'Дальше листает хост',
    votes: (n: number) => count(n, ['голос', 'голоса', 'голосов']),
    nobodyVoted: 'Никто не ответил',
    heroChoice: (name: string) => `Выбор героя: ${name}`,
    agreed: (names: string) => `С тобой совпали: ${names}`,
    nobodyAgreed: 'В этот раз ни с кем не совпало',
    cancelled: 'Герой не ответил — этот вопрос не считается',
    stopOver: 'Остановка позади',
    stopOverAbout: 'Обсудили? Едем дальше.',
    fewPlayers: (time: string) => `Игроков на связи мало. Ждём ещё ${time}, потом покажем итоги.`,
  },

  results: {
    title: 'Поездка окончена 🏁',
    early: 'Поездка закончилась раньше: игроков осталось мало',
    summary: (stops: number, cards: number) => `Позади ${count(stops, STOPS)} и ${count(cards, CARDS)}`,
    again: 'Ещё поездка',
  },

  rules: [
    { icon: '🚂', title: 'Поездка', text: 'Вы едете вместе. На каждой остановке — вопросы друг о друге.' },
    { icon: '👉', title: 'Кто из нас?', text: 'Все тайно выбирают, про кого вопрос. Потом видно, кто кого назвал.' },
    { icon: '🎭', title: 'Что выберет герой?', text: 'Герой честно отвечает, что сделал бы. Остальные угадывают его выбор.' },
    { icon: '🃏', title: 'Очки и джокеры', text: 'Совпали с другими или угадали героя — получаете очки. Джокер удваивает их за один вопрос. Последняя остановка — двойная.' },
    { icon: '🔄', title: 'Другой вопрос', text: 'Не нравится вопрос? Раз за поездку его можно заменить. Кто это сделал, никто не узнает.' },
  ],

  errors: {
    GAME_IN_PROGRESS: 'Поездка уже идёт',
    NO_GAME: 'Поездка уже закончилась',
    NOT_ENOUGH_STOPS: 'Тем мало — включи ещё',
    NOT_ALL_ADULTS: '18+ подтвердили ещё не все',
    TOO_EARLY: 'Пока дальше листает хост',
    INVALID_ANSWER: 'Такого ответа нет — выбери другой',
    NO_JOKER: 'Джокер сюда поставить нельзя',
    SWAP_OVER: 'Заменить вопрос можно только в первые 10 секунд',
    SWAP_USED: 'Замена одна на поездку, и её уже нет',
    NO_OTHER_CARD: 'Других вопросов не осталось',
  } satisfies Partial<Record<WhoErrorCode, NumberText>>,
};

export type WhoTexts = typeof ru;
