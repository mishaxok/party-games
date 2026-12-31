import { MIN_SAMPLE } from '@party/shared';
import { count, plural } from '../../i18n/plural';

const ROUNDS = ['раунд', 'раунда', 'раундов'] as const;
const VOTES = ['голос', 'голоса', 'голосов'] as const;
const TIMES = ['раз', 'раза', 'раз'] as const;
const TRIPS = ['партия', 'партии', 'партий'] as const;
const TITLES = ['титул', 'титула', 'титулов'] as const;
const GUESSES = ['догадка', 'догадки', 'догадок'] as const;

export const ru = {
  title: 'Статистика',
  back: (code: string) => `← В комнату ${code}`,
  counting: 'Считаем… ⏳',
  notFound: (code: string) => `Компании с кодом ${code} нет: её удалили, или в коде ошибка.`,
  offline: 'Сервер не ответил — обнови страницу чуть позже.',
  noRounds: 'Раундов пока нет',
  noRoundsAbout: (code: string) =>
    `Сыграйте хотя бы один раунд в комнате ${code} — и здесь появится, кто лучший шпион, кто вычисляет шпиона и кого чаще всех спрашивают.`,
  play: 'Играть',
  games: 'Игра',
  summary: 'Итоги',
  roundsPlayed: (n: number) => `${plural(n, ROUNDS)} сыграно`,
  spyWins: 'побед шпиона',
  outOf: (part: number, all: number) => `${part} из ${all}`,
  spies: {
    title: 'Лучшие шпионы',
    about: 'Как часто игрок побеждает, когда он шпион.',
    need: `нужно хотя бы ${count(MIN_SAMPLE, ROUNDS)} шпионом`,
  },
  detectives: {
    title: 'Лучшие сыщики',
    about: 'Какая доля голосов мирного попала в настоящего шпиона.',
    need: `нужно хотя бы ${count(MIN_SAMPLE, VOTES)} мирным`,
  },
  suspects: {
    title: 'Под подозрением',
    about: 'Сколько голосов против игрока в среднем за раунд.',
    need: `нужно хотя бы ${count(MIN_SAMPLE, ROUNDS)}`,
    detail: (votes: number, rounds: number) => `${count(votes, VOTES)} за ${count(rounds, ROUNDS)}`,
  },
  items: {
    title: 'Сложные и лёгкие',
    about: 'Как часто шпион побеждает с этой локацией или словом.',
    need: `каждую нужно сыграть хотя бы ${count(MIN_SAMPLE, TIMES)}`,
    forSpy: 'Шпиону проще всего',
    forCivilians: 'Мирным проще всего',
    word: (item: string) => `${item} (слово)`,
  },
  asked: {
    title: 'Кого спрашивают',
    about: 'Сколько вопросов досталось игроку и какая это доля от всех.',
    detail: (n: number) => count(n, TIMES),
  },
  who: {
    noTrips: 'Партий пока нет',
    noTripsAbout: (code: string) =>
      `Сыграйте хотя бы одну партию в комнате ${code} — и здесь появятся титулы и станет видно, кто кого лучше знает.`,
    tripsPlayed: (n: number) => `${plural(n, TRIPS)} сыграно`,
    titlesGiven: (n: number) => `${plural(n, TITLES)} получено`,
    titles: {
      title: 'Титулы за всё время',
      about: 'Титул дают в конце партии. В «Синхроне» и в партиях, которые закончились раньше, титулов нет.',
      detail: (trips: number) => count(trips, TRIPS),
    },
    knowing: {
      title: 'Кто кого лучше знает',
      about: 'Аня → Боря: как часто Аня угадывает ответы и факты Бори. Партии с анонимным голосованием не считаются.',
      need: (n: number) => `про одного человека нужно хотя бы ${count(n, GUESSES)}`,
      showAll: (n: number) => `Показать все: ${n}`,
    },
  },
  notEnough: 'Пока мало данных',
};

export type StatsTexts = typeof ru;
