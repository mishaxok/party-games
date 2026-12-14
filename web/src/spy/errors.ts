import {
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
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
};

/** The server's answer, or a client-side timeout when it never came. */
export type SettingsOutcome = UpdateSettingsResult | { ok: false; error: 'NO_RESPONSE' };

export const SETTINGS_ERROR_TEXT: Record<SettingsErrorCode | 'NO_RESPONSE', string> = {
  NOT_IN_ROOM: 'Ты уже не в комнате — зайди снова',
  NOT_HOST: 'Настройки меняет только хост',
  INVALID_SETTINGS: 'Нужен хотя бы один набор локаций',
  NO_RESPONSE: 'Сервер не ответил — попробуй ещё раз',
};
