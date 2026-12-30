import { PACK_LIMITS, type PackApiErrorCode, type PackType, type QuestionKind } from '@party/shared';
import { count, plural } from '../../i18n/plural';
import type { PackProblem } from '../draft';

const { titleMax, itemMax, itemsMin, itemsMax, rolesMin, rolesMax, optionsMin, optionsMax, questionMax, optionMax, packsPerOwner, changesWindowMinutes } = PACK_LIMITS;
const LOCATIONS = ['локация', 'локации', 'локаций'] as const;
const WORDS = ['слово', 'слова', 'слов'] as const;
const QUESTIONS = ['вопрос', 'вопроса', 'вопросов'] as const;
const ROLES = ['роль', 'роли', 'ролей'] as const;
const MINUTES = ['минуту', 'минуты', 'минут'] as const;

export const ru = {
  title: 'Мои паки',
  allGames: '← Все игры',
  about:
    'Свои наборы локаций, слов и вопросов для игр. Они привязаны к этому браузеру: если очистить данные сайта, доступ к ним пропадёт. Важному паку сделай код кнопкой «Поделиться» и запиши его: по нему пак можно добавить снова.',
  newPack: 'Новый пак',
  addByCode: 'Добавить по коду',
  limit: `Это максимум — ${count(packsPerOwner, ['пак', 'пака', 'паков'])}. Удали ненужный, чтобы добавить новый.`,
  empty: 'Паков пока нет. Создай первый — или добавь пак друга по коду.',
  items: (type: PackType, n: number) => count(n, { locations: LOCATIONS, words: WORDS, questions: QUESTIONS }[type]),
  types: { locations: 'Локации', words: 'Слова', questions: 'Вопросы' },
  code: (code: string) => `код ${code}`,
  edit: 'Изменить',
  share: 'Поделиться',
  delete: 'Удалить пак',
  confirm: 'Подтверждение удаления',
  deleteQuestion: (title: string) => `Удалить «${title}»? Вернуть его не получится.`,
  deleteYes: 'Да, удалить',

  sharing: {
    label: 'Поделиться паком',
    how: 'Друг вводит этот код в «Мои паки» → «Добавить по коду» и получает свою копию: твой пак он не изменит.',
    copy: 'Скопировать код',
    copied: 'Скопировано',
    copyFailed: 'Не получилось скопировать — просто продиктуй код',
    turnOff: 'Отключить код',
    about: 'Пак получит код из 4 букв. Скопировать пак сможет любой, кто знает код. Его можно отключить.',
    get: 'Получить код',
  },

  byCode: {
    code: 'Код пака',
    notFound: 'Пака с таким кодом нет: проверь буквы',
    yourCopy: 'У тебя будет своя копия, её можно менять.',
    add: 'Добавить себе',
    find: 'Найти',
  },

  editor: {
    editing: (title: string) => `Изменить «${title}»`,
    title: 'Название пака',
    titlePlaceholder: 'Например, Наш офис',
    type: 'Что в паке',
    typeAbout: { locations: 'Места, и у каждого — роли для игроков.', words: 'Просто слова, без ролей.', questions: 'Вопросы для «Кто из нас?». Одна строка — один вопрос, и по ней видно, чем он станет:' },
    questions: {
      one: 'Вопрос',
      /** Как имя героя пишется в строке; сервер понимает и {hero}. */
      hero: '{герой}',
      examples: ['Кто из нас опоздает на свою свадьбу?', 'Кот завёл канал. Первый пост: ___', 'Что {герой} делает в пробке? | Поёт | Спит'],
      kinds: { vote: '«Кто из нас?»: все называют игрока', quip: '«Смешнее всех»: все пишут шутку', hero: '«Что выберет герой?»: надо угадать' } satisfies Record<QuestionKind, string>,
      insert: 'Вставить знак',
      insertSign: (sign: string) => `Вставить ${sign}`,
    },
    hiddenRoles: 'В паке слов ролей нет: если сохранить так, роли пропадут. Вернёшь «Локации» — вернутся.',
    atLeast: `нужно хотя бы ${itemsMin}`,
    addCategory: '+ Категория',
    categoryAbout: 'Категории — по желанию: это подсказка для шпиона, например «Транспорт».',
    noCategory: 'Без категории',
    categoryName: 'Название категории',
    removeCategory: (name: string) => `Удалить категорию «${name}»`,
    confirmCategory: (name: string) => `Удалить категорию «${name}» и всё, что в ней?`,
    newItem: { locations: 'Новая локация', words: 'Новое слово', questions: 'Новый вопрос' },
    remove: (text: string) => `Удалить «${text}»`,
    unnamed: 'Без названия',
    noRoles: 'нет ролей',
    roles: (n: number) => count(n, ROLES),
    openLocation: (text: string) => `Локация «${text}»`,
    locationName: 'Название локации',
    rolesAbout: `Роли: от ${rolesMin} до ${rolesMax}. Если игроков больше, роли повторятся.`,
    role: 'Роль',
    newRole: 'Новая роль',
    removeRole: (text: string) => `Удалить роль «${text}»`,
    confirmLocation: (text: string) => `Удалить «${text}» вместе с ролями?`,
    fold: 'Свернуть',
    add: 'Добавить',
    addWhat: (what: string) => `Добавить: ${what.toLowerCase()}`,
    itemRepeats: 'Уже есть в этом паке',
    roleRepeats: 'Такая роль уже есть',
    save: 'Сохранить',
    cannotSave: 'Пока не сохранить: исправь то, что отмечено красным',
    confirmLeave: 'Выйти без сохранения? Изменения пропадут.',
  },

  list: {
    open: 'Вставить списком',
    about: 'Каждая строка — слово или локация с ролями: «Пляж: спасатель, турист». Категория — строка «## Транспорт».',
    aboutQuestions: 'Каждая строка — вопрос. Пропуск для шутки — ___, варианты для героя — через |.',
    label: 'Список',
    example: 'Пляж: спасатель, турист\nСамолёт: пилот, пассажир',
    add: 'Добавить в пак',
    allRepeat: 'Всё это уже есть в паке',
    nothing: 'В списке ничего нет',
    added: (added: number, skipped: number) =>
      `Добавлено: ${added}${skipped > 0 ? `, повторов пропущено: ${skipped}` : ''}`,
  },

  problems: {
    NO_TITLE: 'Напиши название',
    NO_TYPE: 'Выбери, что в паке',
    REPEATED: 'Уже есть',
    EMPTY: 'Пусто: заполни или удали',
    TITLE_TOO_LONG: `Не длиннее ${titleMax} символов`,
    TOO_LONG: `Не длиннее ${itemMax} символов`,
    QUESTION_TOO_LONG: `Вопрос — до ${questionMax} символов, вариант — до ${optionMax}`,
    ONE_LINE: 'Без переносов строк',
    NO_COLON: 'Без двоеточия',
    NO_HASH: 'Не может начинаться с #',
    NO_COMMA: 'Без запятой',
    NEED_ROLES: `Нужна хотя бы ${count(rolesMin, ROLES)}`,
    TOO_MANY_ROLES: `Ролей — не больше ${rolesMax}`,
    REPEATED_ROLES: 'Роли не должны повторяться',
    WORD_WITH_ROLES: 'У слов нет ролей',
    ONE_GAP: 'Пропуск ___ может быть только один',
    GAP_WITH_OPTIONS: 'Или пропуск ___, или варианты — не вместе',
    HERO_ALONE: '{герой} — только в вопросе с вариантами или с пропуском ___',
    TOO_MANY_HEROES: '{герой} может быть только один раз',
    OPTIONS_COUNT: `Вариантов — от ${optionsMin} до ${optionsMax}`,
    REPEATED_OPTIONS: 'Варианты не должны повторяться',
    NO_BAR: 'Без черты |',
    TOO_FEW_ITEMS: `Нужно хотя бы ${itemsMin}`,
    TOO_MANY_ITEMS: `Не больше ${itemsMax}`,
    REPEATED_ITEMS: 'Есть повторы',
    WRONG_SHAPE: 'Что-то не так с паком — обнови страницу',
  } satisfies Record<PackProblem, string>,

  errors: {
    INVALID: 'Пак не прошёл проверку',
    TOO_MANY_PACKS: `Можно хранить не больше ${packsPerOwner} паков — удали ненужный`,
    NOT_FOUND: 'Пак не найден — возможно, его уже удалили',
    UNAUTHORIZED: 'Ключ к твоим пакам в этом браузере повреждён',
    RATE_LIMITED: `Слишком много попыток подряд — подожди до ${changesWindowMinutes} минут`,
    BAD_REQUEST: 'Что-то пошло не так — попробуй ещё раз',
    TOO_LARGE: 'Пак слишком большой',
    NETWORK: 'Нет связи с сервером — попробуй ещё раз',
  } satisfies Record<PackApiErrorCode | 'NETWORK', string>,
  /** RATE_LIMITED when the server said how long to wait. */
  waitMinutes: (n: number) => `Слишком много попыток подряд — попробуй через ${n} ${plural(n, MINUTES)}`,
};

export type PackTexts = typeof ru;
