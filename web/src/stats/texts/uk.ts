import { MIN_SAMPLE } from '@party/shared';
import { count, plural } from '../../i18n/plural';
import type { StatsTexts } from './ru';

const ROUNDS = ['раунд', 'раунди', 'раундів'] as const;
const VOTES = ['голос', 'голоси', 'голосів'] as const;
const TIMES = ['раз', 'рази', 'разів'] as const;
const TRIPS = ['партія', 'партії', 'партій'] as const;
const TITLES = ['титул', 'титули', 'титулів'] as const;
const GUESSES = ['здогадка', 'здогадки', 'здогадок'] as const;

export const uk: StatsTexts = {
  title: 'Статистика',
  back: (code) => `← До кімнати ${code}`,
  counting: 'Рахуємо… ⏳',
  notFound: (code) => `Компанії з кодом ${code} немає: її видалили, або в коді помилка.`,
  offline: 'Сервер не відповів — онови сторінку трохи пізніше.',
  noRounds: 'Раундів поки немає',
  noRoundsAbout: (code) =>
    `Зіграйте хоча б один раунд у кімнаті ${code} — і тут з’явиться, хто найкращий шпигун, хто викриває шпигуна й кого найчастіше запитують.`,
  play: 'Грати',
  games: 'Гра',
  summary: 'Підсумки',
  roundsPlayed: (n) => `${plural(n, ROUNDS)} зіграно`,
  spyWins: 'перемог шпигуна',
  outOf: (part, all) => `${part} із ${all}`,
  spies: {
    title: 'Найкращі шпигуни',
    about: 'Як часто гравець перемагає, коли він шпигун.',
    need: `потрібно хоча б ${count(MIN_SAMPLE, ROUNDS)} шпигуном`,
  },
  detectives: {
    title: 'Найкращі детективи',
    about: 'Яка частка голосів мирного влучила у справжнього шпигуна.',
    need: `потрібно хоча б ${count(MIN_SAMPLE, VOTES)} мирним`,
  },
  suspects: {
    title: 'Під підозрою',
    about: 'Скільки голосів проти гравця в середньому за раунд.',
    need: `потрібно хоча б ${count(MIN_SAMPLE, ROUNDS)}`,
    detail: (votes, rounds) => `${count(votes, VOTES)} за ${count(rounds, ROUNDS)}`,
  },
  items: {
    title: 'Складні та легкі',
    about: 'Як часто шпигун перемагає з цією локацією або словом.',
    need: `кожну треба зіграти хоча б ${count(MIN_SAMPLE, TIMES)}`,
    forSpy: 'Шпигуну найпростіше',
    forCivilians: 'Мирним найпростіше',
    word: (item) => `${item} (слово)`,
  },
  asked: {
    title: 'Кого запитують',
    about: 'Скільки запитань дісталося гравцеві та яка це частка від усіх.',
    detail: (n) => count(n, TIMES),
  },
  who: {
    noTrips: 'Партій поки немає',
    noTripsAbout: (code) =>
      `Зіграйте хоча б одну партію в кімнаті ${code} — і тут з’являться титули та стане видно, хто кого краще знає.`,
    tripsPlayed: (n) => `${plural(n, TRIPS)} зіграно`,
    titlesGiven: (n) => `${plural(n, TITLES)} отримано`,
    titles: {
      title: 'Титули за весь час',
      about: 'Титул дають наприкінці партії. У «Синхроні» та в партіях, які закінчилися раніше, титулів немає.',
      detail: (trips) => count(trips, TRIPS),
    },
    knowing: {
      title: 'Хто кого краще знає',
      about: 'Аня → Боря: як часто Аня вгадує відповіді та факти Борі. Партії з анонімним голосуванням не рахуються.',
      need: (n) => `про одну людину потрібно хоча б ${count(n, GUESSES)}`,
      showAll: (n) => `Показати всі: ${n}`,
    },
  },
  notEnough: 'Поки мало даних',
};
