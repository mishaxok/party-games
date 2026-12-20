import { spyHint, type SpyDifficulty, type SpyMode } from '@party/shared';

/** One card of the "how to play" screen. */
export interface HowToPlayCard {
  icon: string;
  title: string;
  text: string;
}

export const DIFFICULTY_NAME: Record<SpyDifficulty, string> = {
  easy: 'Лёгкий',
  normal: 'Обычный',
  hard: 'Хардкор',
};

/** What the spy sees, in one sentence (SPEC 2.2 via spyHint): for the lobby and the rules. */
export function spyHintText(mode: SpyMode, difficulty: SpyDifficulty): string {
  const words = mode === 'words';
  const hint = spyHint(mode, difficulty);
  const seen: string[] = [];
  if (hint.list) seen.push(words ? 'список слов' : 'список локаций');
  if (hint.category) seen.push(words ? 'категорию слова' : 'категорию загаданной локации');
  if (seen.length === 0) return `Шпион не видит ничего и вписывает ${words ? 'слово' : 'локацию'} сам.`;
  return `Шпион видит ${seen.join(' и ')}${hint.list ? '' : ' и вписывает ответ сам'}.`;
}

/**
 * The basic rules of Spy, one idea per card, told for the room's mode and difficulty
 * (outside a room: locations on normal). The screen just shows whatever list it gets.
 */
export function spyRules(mode: SpyMode = 'locations', difficulty: SpyDifficulty = 'normal'): readonly HowToPlayCard[] {
  const words = mode === 'words';
  const fromList = spyHint(mode, difficulty).list;
  const what = words ? 'слово' : 'локацию';
  return [
    {
      icon: '🕵️',
      title: 'Один из вас — шпион',
      text:
        (words
          ? 'Все получают одно и то же слово, кроме шпиона. '
          : 'Все получают одну и ту же локацию и роль в ней, кроме шпиона. ') + spyHintText(mode, difficulty),
    },
    ...COMMON_RULES,
    {
      icon: '🎯',
      title: 'Шпион может угадать',
      text: `В любой момент шпион может ${fromList ? 'назвать' : 'вписать'} ${what}, но только один раз. Угадал — он победил, нет — победа мирных.`,
    },
  ];
}

const COMMON_RULES: readonly HowToPlayCard[] = [
  {
    icon: '👆',
    title: 'Посмотри карточку тайком',
    text: 'Держи палец на карточке — она откроется. Отпусти — закроется. Никому её не показывай.',
  },
  {
    icon: '🎤',
    title: 'Спрашивайте по очереди',
    text: 'Первого выберет игра. Задал вопрос — нажми, кого спросил: теперь его очередь. Сразу спросить в ответ нельзя. Спрашивай так, чтобы шпион не понял.',
  },
  {
    icon: '🗳',
    title: 'Голосуйте за подозреваемого',
    text: 'Голосовать можно в любой момент. Большинство поймало шпиона — победа мирных. Обвинили мирного — победил шпион.',
  },
];

export const HOW_TO_PLAY_SEEN_KEY = 'spy:howToPlaySeen';

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

/** localStorage may be missing or throw (private mode in some browsers): then just show the rules. */
function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Has this browser already seen the rules? Shown automatically only the first time. */
export function hasSeenHowToPlay(store: Storage | null = storage()): boolean {
  try {
    return store?.getItem(HOW_TO_PLAY_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function markHowToPlaySeen(store: Storage | null = storage()): void {
  try {
    store?.setItem(HOW_TO_PLAY_SEEN_KEY, '1');
  } catch {
    // Can't remember: the rules will show again next time, nothing worse.
  }
}
