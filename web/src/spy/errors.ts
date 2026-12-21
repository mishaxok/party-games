import {
  MAX_COMPANIES_PER_OWNER,
  MAX_COMPANY_NAME_LENGTH,
  MAX_CUSTOM_SETS,
  MAX_MESSAGE_LENGTH,
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  MIN_PLAYERS,
  type GameActionResult,
  type DeleteCompanyErrorCode,
  type DeleteCompanyResult,
  type GameErrorCode,
  type PinErrorCode,
  type PinRoomResult,
  type RoomErrorCode,
  type SettingsErrorCode,
  type UpdateSettingsResult,
} from '@party/shared';

export const ROOM_ERROR_TEXT: Record<RoomErrorCode, string> = {
  INVALID_NAME: `Введи имя (до ${MAX_NAME_LENGTH} символов)`,
  INVALID_CODE: 'Код комнаты — 4 латинские буквы',
  ROOM_NOT_FOUND: 'Комната не найдена — проверь код',
  ROOM_FULL: `В комнате уже ${MAX_PLAYERS} игроков`,
  NAME_TAKEN: 'Это имя уже занято в комнате',
  GAME_IN_PROGRESS: 'В комнате уже идёт раунд — подожди, пока он закончится',
  SESSION_NOT_FOUND: 'Тебя уже нет в этой комнате — войди заново',
};

export type PinOutcome = PinRoomResult | { ok: false; error: 'NO_RESPONSE' };

export const PIN_ERROR_TEXT: Record<PinErrorCode | 'NO_RESPONSE', string> = {
  NOT_IN_ROOM: 'Ты уже не в комнате — зайди снова',
  NOT_HOST: 'Закрепить комнату может только хост',
  ALREADY_PINNED: 'Комната уже закреплена',
  INVALID_COMPANY_NAME: `Введи название (до ${MAX_COMPANY_NAME_LENGTH} символов)`,
  TOO_MANY_COMPANIES: `У тебя уже ${MAX_COMPANIES_PER_OWNER} компаний — больше нельзя`,
  NO_RESPONSE: 'Сервер не ответил — попробуй ещё раз',
};

export type DeleteCompanyOutcome = DeleteCompanyResult | { ok: false; error: 'NO_RESPONSE' };

export const DELETE_COMPANY_ERROR_TEXT: Record<DeleteCompanyErrorCode | 'NO_RESPONSE', string> = {
  NOT_IN_ROOM: 'Ты уже не в комнате — зайди снова',
  NOT_PINNED: 'Компании уже нет',
  NOT_OWNER: 'Удалить компанию может только её владелец',
  NO_RESPONSE: 'Сервер не ответил — попробуй ещё раз',
};

/** The server's answer, or a client-side timeout when it never came. */
export type SettingsOutcome = UpdateSettingsResult | { ok: false; error: 'NO_RESPONSE' };

export const SETTINGS_ERROR_TEXT: Record<SettingsErrorCode | 'NO_RESPONSE', string> = {
  NOT_IN_ROOM: 'Ты уже не в комнате — зайди снова',
  NOT_HOST: 'Настройки меняет только хост',
  INVALID_SETTINGS: 'Нужен хотя бы один набор',
  GAME_IN_PROGRESS: 'Во время раунда настройки не меняются',
  PACK_NOT_FOUND: 'Пак не найден — возможно, его удалили',
  TOO_MANY_PACKS: `В комнату можно взять не больше ${MAX_CUSTOM_SETS} своих паков`,
  NO_RESPONSE: 'Сервер не ответил — попробуй ещё раз',
};

export type GameOutcome = GameActionResult | { ok: false; error: 'NO_RESPONSE' };

export const GAME_ERROR_TEXT: Record<GameErrorCode | 'NO_RESPONSE', string> = {
  NOT_IN_ROOM: 'Ты уже не в комнате — зайди снова',
  NOT_HOST: 'Это может только хост',
  NOT_ENOUGH_PLAYERS: `Нужно минимум ${MIN_PLAYERS} игрока`,
  GAME_IN_PROGRESS: 'Раунд уже идёт',
  NO_GAME: 'Раунд уже закончился',
  NO_RESULTS: 'Итогов уже нет',
  NOT_SPY: 'Ты не шпион 🙂 Эта кнопка — для шпиона',
  INVALID_VOTE: 'За этого игрока проголосовать нельзя',
  INVALID_GUESS: 'Не получилось — назови локацию из списка или впиши слово',
  NOT_YOUR_TURN: 'Сейчас спрашивает другой игрок',
  INVALID_TARGET: 'Этого игрока сейчас спросить нельзя',
  NOT_IN_THIS_MODE: 'В этом режиме так нельзя',
  INVALID_TEXT: `Напиши что-нибудь — до ${MAX_MESSAGE_LENGTH} символов`,
  AWAITING_ANSWER: 'Сначала дождись ответа на свой вопрос',
  NOT_ASKED: 'Тебя сейчас никто не спрашивал',
  TOO_FAST: 'Не так быстро — подожди пару секунд',
  FEED_FULL: 'В этом раунде уже слишком много вопросов',
  NO_RESPONSE: 'Сервер не ответил — попробуй ещё раз',
};
