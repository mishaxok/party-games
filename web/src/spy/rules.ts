import type { SpyMode } from '@party/shared';

/** One card of the "how to play" screen. */
export interface HowToPlayCard {
  icon: string;
  title: string;
  text: string;
}

/**
 * The basic rules of Spy, one idea per card, told for the room's mode (outside a room: locations).
 * Stage 6 will add a card about the difficulty; the screen just shows whatever list it gets.
 */
export function spyRules(mode: SpyMode = 'locations'): readonly HowToPlayCard[] {
  const words = mode === 'words';
  return [
    {
      icon: '🕵️',
      title: 'Один из вас — шпион',
      text: words
        ? 'Все получают одно и то же слово. Все, кроме шпиона: он знает только категорию слова.'
        : 'Все получают одну и ту же локацию и роль в ней. Все, кроме шпиона: он не знает, где вы.',
    },
    ...COMMON_RULES,
    {
      icon: '🎯',
      title: 'Шпион может угадать',
      text: words
        ? 'В любой момент шпион может вписать слово, но только один раз. Угадал — он победил, нет — победа мирных.'
        : 'В любой момент шпион может назвать локацию, но только один раз. Угадал — он победил, нет — победа мирных.',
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
    text: 'Первого спрашивающего выберет игра. Кто ответил — спрашивает следующего. Спрашивай так, чтобы свои поняли, а шпион — нет.',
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
