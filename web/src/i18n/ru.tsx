// Russian: the first language and the list of all texts. The others must have the same (type Texts).
import type { ReactNode } from 'react';
import {
  MAX_COMPANIES_PER_OWNER,
  MAX_COMPANY_NAME_LENGTH,
  MAX_CUSTOM_SETS,
  MAX_MESSAGE_LENGTH,
  MAX_NAME_LENGTH,
  type DeleteCompanyErrorCode,
  type GameErrorCode,
  type PinErrorCode,
  type RoomErrorCode,
  type SettingsErrorCode,
} from '@party/shared';
import { count, plural, type NumberText } from './plural';

const PLAYERS = ['игрок', 'игрока', 'игроков'] as const;
const VOTES = ['голос', 'голоса', 'голосов'] as const;
const NO_RESPONSE = 'Сервер не ответил — попробуй ещё раз';
const NOT_IN_ROOM = 'Ты уже не в комнате — зайди снова';

export const ru = {
  spy: 'Шпион',
  who: 'Кто из нас?',
  cancel: 'Отмена',
  close: 'Закрыть',
  loading: 'Загружаем…',
  loadFailed: 'Не получилось загрузить страницу',
  reload: 'Обновить',
  you: '(ты)',
  host: 'Хост',
  offlinePlace: 'Нет связи — место сохранено',
  leaveRoom: 'Выйти из комнаты',
  location: 'Локация',
  word: 'Слово',
  category: 'Категория',

  site: {
    title: 'Настройки сайта',
    about: 'Только для тебя, на этом телефоне. Настройки игры выбирает хост в комнате.',
    language: 'Язык',
    colours: 'Цвета',
    themes: { violet: 'Фиолетовая', newyear: 'Новогодняя', ocean: 'Океан', sunset: 'Закат', neon: 'Неон' },
    background: 'Фон',
    schemes: { auto: 'Авто', light: 'Светлый', dark: 'Тёмный' },
    autoHint: 'Светлый или тёмный — как на телефоне.',
    textSize: 'Размер текста',
    sizes: { normal: 'Обычный', large: 'Крупный', huge: 'Огромный' },
    font: 'Шрифт',
    fonts: { system: 'Обычный', serif: 'С засечками', round: 'Округлый', hand: 'Рукописный', pixel: 'Пиксельный' },
    signals: 'Сигналы',
    sound: 'Звуки',
    vibration: 'Вибрация',
    signalsHint: 'Начало раунда, твой ход, осталась минута, время вышло, итоги. У шпиона они такие же, как у всех.',
    done: 'Готово',
    reset: 'Сбросить настройки',
  },

  home: {
    name: 'Твоё имя',
    namePlaceholder: 'Имя или прозвище',
    code: 'Код комнаты',
    join: 'Войти в комнату',
    create: 'Создать комнату',
    packs: 'Мои паки — свои локации и слова',
  },

  connection: {
    returning: (code: string) => `Возвращаемся в комнату ${code}…`,
    updating: 'Сервер обновляется — через минуту можно будет играть снова',
    lostInRoom: 'Нет связи — переподключаемся, твоё место сохранено…',
    lost: 'Нет связи с сервером…',
    roomClosed: 'Комната закрылась — создай новую или войди по коду',
    otherTab: 'Игра открыта в другой вкладке или на другом устройстве',
  },

  lobby: {
    companyCode: 'Код компании — он не меняется',
    code: 'Код комнаты',
    qr: (code: string) => `QR-код для входа в комнату ${code}`,
    scan: 'Наведи камеру телефона, чтобы войти',
    share: 'Поделиться ссылкой',
    shareCopied: 'Ссылка скопирована ✅',
    shareFailed: 'Не получилось — скопируй ссылку ниже',
    invite: (code: string) => `Заходи в комнату ${code}`,
    players: 'Игроки',
    start: 'Начать раунд',
    startNew: 'Начать новый раунд',
    waitPlayers: (missing: number) => `Ждём ещё игроков: минимум ${missing}`,
    ready: 'Все в сборе? Жми «Начать»',
    waitHost: 'Ждём, пока хост начнёт раунд',
    stats: 'Статистика компании',
  },

  settings: {
    title: 'Настройки',
    hostOnly: 'Настройки выбирает хост 👑',
    mode: 'Режим',
    modes: { locations: 'Локации', words: 'Слова' },
    modeHint: { locations: 'Мирные знают локацию и свою роль в ней.', words: 'Мирные знают слово.' },
    game: 'Игра',
    how: 'Как играем',
    live: 'Вживую',
    online: 'Онлайн',
    liveHint: 'Вопросы задаёте вслух, а ход передаёте нажатием.',
    onlineHint: 'Вопросы и ответы пишете в игре: можно играть по видеосвязи.',
    difficulty: 'Сложность',
    difficultyForSpy: 'Сложность для шпиона',
    difficulties: { easy: 'Лёгкий', normal: 'Обычный', hard: 'Хардкор' },
    round: 'Раунд',
    roundLength: 'Длина раунда',
    minutes: (n: number) => `${n} мин`,
    sets: { locations: 'Наборы локаций', words: 'Паки слов' },
    total: (n: number) => `всего ${n}`,
    groups: { everyday: 'Вокруг нас', world: 'Мир', culture: 'Культура и отдых', games: 'Игры', faraway: 'Далеко и необычно' },
    selectAll: 'Выбрать все',
    selectNone: 'Снять все',
    myPacks: 'Мои паки',
    noOwn: { locations: 'Своих локаций пока нет.', words: 'Своих паков слов пока нет.' },
    createPack: 'Создай свой пак',
    createPackThen: ' — он появится здесь.',
    openPacks: 'Открыть «Мои паки»',
    packsFailed: 'Не удалось загрузить твои паки',
  },

  company: {
    label: 'Компания',
    pinTitle: 'Играете часто? 🏠',
    pinAbout: (code: string): ReactNode => (
      <>
        Закрепи комнату: код <b>{code}</b> останется за вашей компанией, заходите по нему в любой день.
      </>
    ),
    name: 'Название компании',
    namePlaceholder: 'Например, Пятничные',
    pin: 'Закрепить',
    pinRoom: 'Закрепить комнату',
    mineTitle: 'Твоя компания 🏠',
    mineAbout: 'Ты владелец этой компании: код останется за вами, пока ты её не удалишь.',
    confirm: 'Подтверждение удаления',
    deleteQuestion: (name: string) =>
      `Удалить «${name}» вместе со всей статистикой? Вернуть её не получится. Доиграть сейчас можно, а потом код перестанет работать.`,
    deleteYes: 'Да, удалить',
    delete: 'Удалить компанию',
  },

  card: {
    label: 'Твоя карточка: держи, чтобы посмотреть',
    hold: 'Держи палец, чтобы посмотреть',
    release: 'Отпусти — и карточка закроется',
    spy: 'Ты шпион',
    spyAbout: { locations: 'Все знают, где вы, кроме тебя.', words: 'Все знают слово, кроме тебя.' },
    scroll: 'Не отпуская, веди пальцем вверх — список прокрутится',
    choices: { locations: 'Возможные локации:', words: 'Возможные слова:' },
    noHints: 'Подсказок нет — слушай вопросы и ответы.',
    role: 'Твоя роль',
    missing: 'Карточка не пришла — попроси хоста начать раунд заново',
    secret: 'Не показывай карточку другим.',
  },

  game: {
    round: (n: number) => `Раунд ${n}`,
    timeUp: 'Время вышло! ⏰',
    discuss: 'Обсудите, кто шпион',
    whoIsSpy: 'Кто шпион?',
    voteHint: (votes: number, players: number) =>
      `Чтобы обвинить, нужно ${count(votes, VOTES)} из ${players}. Нажми ещё раз, чтобы забрать голос.`,
    votes: (n: number) => count(n, VOTES),
    asksNow: 'Сейчас спрашивает',
    vote: 'Шпион?',
    myVote: 'Мой голос ✓',
    confirmVote: (name: string) =>
      `Голосуешь за то, что шпион — ${name}?\nЕсли наберётся большинство, раунд закончится.`,
    guess: { locations: 'Я шпион — назвать локацию', words: 'Я шпион — назвать слово' },
    confirmGuess: (answer: string) => `Назвать «${answer}»? Попытка одна.`,
    end: 'Закончить раунд без решения',
    confirmEnd: 'Закончить раунд без решения?\nШпиона не вычислили — значит, он победил.',
  },

  turn: {
    label: 'Чей ход',
    first: 'Первым спрашивает',
    now: 'Сейчас спрашивает',
    youFirst: 'Ты спрашиваешь первым! 🎤',
    you: 'Твоя очередь спрашивать! 🎤',
    askAloud: 'Задай вопрос и нажми, кому:',
    notBack: (name: string) => `${name} только что спрашивал(а) тебя — в ответ нельзя.`,
  },

  online: {
    label: 'Вопросы и ответы',
    feed: 'Лента',
    empty: 'Вопросов пока нет — первый вопрос за спрашивающим.',
    waiting: 'ждём ответа…',
    noAnswer: 'без ответа',
    answerTo: (name: string) => `${name} спрашивает тебя — ответь`,
    answer: 'Ответить',
    waitsFor: (asker: string, target: string): ReactNode => (
      <>
        <b>{asker}</b> ждёт ответа от <b>{target}</b>
      </>
    ),
    whom: 'Кого спросишь?',
    whomLabel: 'Кого спросить',
    questionFor: (name: string) => `Вопрос для: ${name}`,
    ask: 'Спросить',
  },

  guess: {
    label: { locations: 'Назвать локацию', words: 'Назвать слово' },
    title: { locations: 'Где мы? 🕵️', words: 'Какое слово? 🕵️' },
    about: 'Угадаешь — победа твоя. Ошибёшься — победят мирные. Попытка одна.',
    answer: 'Твой ответ',
    hint: 'Регистр и «ё» не важны.',
    submit: 'Назвать',
  },

  results: {
    title: (n: number) => `Итоги раунда ${n}`,
    spyWon: 'Шпион победил 🕵️',
    civiliansWon: 'Мирные победили 🎉',
    caught: 'Большинство вычислило шпиона',
    wrongAccusation: (name: string) => `Обвинили мирного игрока — ${name}`,
    guessed: {
      locations: (guess: string) => `Шпион угадал локацию: «${guess}»`,
      words: (guess: string) => `Шпион угадал слово: «${guess}»`,
    },
    missed: (guess: string) => `Шпион ошибся и назвал «${guess}»`,
    noDecision: 'Шпиона так и не вычислили',
    teamWon: 'Твоя команда победила! 🏆',
    teamLost: 'Твоя команда проиграла 😔',
    whoVoted: 'Кто за кого голосовал',
    didNotVote: 'не голосовал(а)',
    again: 'Ещё раунд',
    needPlayers: (missing: number) => `Для нового раунда нужно ещё игроков: ${missing}`,
    toLobby: 'В лобби — сменить настройки',
    waitHost: 'Ждём, пока хост начнёт новый раунд',
  },

  rules: {
    title: 'Как играть',
    inThisRoom: 'В этой комнате',
    page: (n: number, total: number) => `Карточка ${n} из ${total}`,
    back: 'Назад',
    next: 'Дальше',
    done: 'Понятно, играем!',
    /** What the spy sees on each difficulty (spyHint decides which one). */
    spySees: {
      locations: {
        both: 'Шпион видит список локаций и категорию загаданной локации.',
        list: 'Шпион видит список локаций.',
        category: 'Шпион видит категорию загаданной локации и вписывает ответ сам.',
        nothing: 'Шпион не видит ничего и вписывает локацию сам.',
      },
      words: {
        both: 'Шпион видит список слов и категорию слова.',
        list: 'Шпион видит список слов.',
        category: 'Шпион видит категорию слова и вписывает ответ сам.',
        nothing: 'Шпион не видит ничего и вписывает слово сам.',
      },
    },
    spyTitle: 'Один из вас — шпион',
    spyText: {
      locations:
        'Все получают одну и ту же локацию и роль в ней. Шпион получает только «Ты шпион» и пытается понять, где все.',
      words: 'Все получают одно и то же слово. Шпион получает только «Ты шпион» и пытается понять, какое.',
    },
    lookTitle: 'Посмотри карточку тайком',
    lookText: 'Держи палец на карточке — она откроется. Отпусти — закроется. Никому её не показывай.',
    liveTitle: 'Спрашивайте вслух по очереди',
    liveText:
      'Первого выберет игра. Задай вопрос вслух и нажми на того, кого спрашиваешь: теперь его очередь. Сразу спросить в ответ нельзя.',
    onlineTitle: 'Пишите вопросы по очереди',
    onlineText:
      'Первого выберет игра. Выбери игрока и напиши вопрос, он отвечает — и теперь его очередь. Сразу спросить в ответ нельзя.',
    voteTitle: 'Голосуйте за подозреваемого',
    voteText:
      'Голосовать можно в любой момент. Большинство поймало шпиона — победа мирных. Обвинили мирного — победил шпион.',
    difficultyTitle: (difficulty: string) => `Сложность «${difficulty}»`,
    oneTry: {
      locations: { list: 'Назвать локацию', type: 'Вписать локацию' },
      words: { list: 'Назвать слово', type: 'Вписать слово' },
    },
    oneTryRest: 'можно один раз, в любой момент: угадал — победил, нет — победа мирных.',
  },

  errors: {
    room: {
      INVALID_NAME: `Введи имя (до ${MAX_NAME_LENGTH} символов)`,
      INVALID_CODE: 'Код комнаты — 4 латинские буквы',
      ROOM_NOT_FOUND: 'Комната не найдена — проверь код',
      ROOM_FULL: (max: number) => `В комнате уже ${count(max, PLAYERS)}`,
      NAME_TAKEN: 'Это имя уже занято в комнате',
      GAME_IN_PROGRESS: 'В комнате уже идёт раунд — подожди, пока он закончится',
      SESSION_NOT_FOUND: 'Тебя уже нет в этой комнате — войди заново',
      TOO_MANY_TRIES: 'Слишком много попыток — подожди 10 минут',
      SERVER_FULL: 'Сервер переполнен — попробуй чуть позже',
      UNKNOWN_GAME: 'Такой игры на сервере нет — обнови страницу',
      NO_RESPONSE,
    } satisfies Record<RoomErrorCode | 'NO_RESPONSE', NumberText>,
    pin: {
      NOT_IN_ROOM,
      NOT_HOST: 'Закрепить комнату может только хост',
      NOT_IN_THIS_GAME: 'Комнату этой игры закрепить пока нельзя',
      ALREADY_PINNED: 'Комната уже закреплена',
      INVALID_COMPANY_NAME: `Введи название (до ${MAX_COMPANY_NAME_LENGTH} символов)`,
      TOO_MANY_TRIES: 'Слишком много закреплённых комнат за день — попробуй завтра',
      TOO_MANY_COMPANIES: `У тебя уже ${count(MAX_COMPANIES_PER_OWNER, ['компания', 'компании', 'компаний'])} — больше нельзя`,
      NO_RESPONSE,
    } satisfies Record<PinErrorCode | 'NO_RESPONSE', string>,
    deleteCompany: {
      NOT_IN_ROOM,
      NOT_PINNED: 'Компании уже нет',
      NOT_OWNER: 'Удалить компанию может только её владелец',
      NO_RESPONSE,
    } satisfies Record<DeleteCompanyErrorCode | 'NO_RESPONSE', string>,
    settings: {
      NOT_IN_ROOM,
      NOT_HOST: 'Настройки меняет только хост',
      INVALID_SETTINGS: 'Нужен хотя бы один набор',
      GAME_IN_PROGRESS: 'Во время раунда настройки не меняются',
      PACK_NOT_FOUND: 'Пак не найден — возможно, его удалили',
      TOO_MANY_PACKS: `В комнату можно взять не больше ${MAX_CUSTOM_SETS} своих паков`,
      NO_RESPONSE,
    } satisfies Record<SettingsErrorCode | 'NO_RESPONSE', string>,
    game: {
      NOT_IN_ROOM,
      NOT_HOST: 'Это может только хост',
      NOT_ENOUGH_PLAYERS: (min: number) => `Нужно минимум ${count(min, PLAYERS)}`,
      GAME_IN_PROGRESS: 'Раунд уже идёт',
      NO_GAME: 'Раунд уже закончился',
      NO_RESULTS: 'Итогов уже нет',
      NOT_SPY: 'Ты не шпион 🙂 Эта кнопка — для шпиона',
      INVALID_VOTE: 'За этого игрока проголосовать нельзя',
      INVALID_GUESS: 'Не получилось — назови локацию из списка или впиши слово',
      NOT_YOUR_TURN: 'Сейчас спрашивает другой игрок',
      INVALID_TARGET: 'Этого игрока сейчас спросить нельзя',
      NOT_IN_THIS_MODE: 'В этом режиме так нельзя',
      INVALID_ACTION: 'Не получилось — обнови страницу и попробуй ещё раз',
      INVALID_TEXT: `Напиши что-нибудь — до ${MAX_MESSAGE_LENGTH} символов`,
      AWAITING_ANSWER: 'Сначала дождись ответа на свой вопрос',
      NOT_ASKED: 'Тебя сейчас никто не спрашивал',
      TOO_FAST: 'Не так быстро — подожди пару секунд',
      FEED_FULL: 'В этом раунде уже слишком много вопросов',
      NO_RESPONSE,
    } satisfies Record<GameErrorCode | 'NO_RESPONSE', NumberText>,
  },
};

export type Texts = typeof ru;
