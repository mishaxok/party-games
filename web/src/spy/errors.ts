import { MAX_NAME_LENGTH, MAX_PLAYERS, type RoomErrorCode } from '@party/shared';

export const ROOM_ERROR_TEXT: Record<RoomErrorCode, string> = {
  INVALID_NAME: `Введи имя (до ${MAX_NAME_LENGTH} символов)`,
  INVALID_CODE: 'Код комнаты — 4 латинские буквы',
  ROOM_NOT_FOUND: 'Комната не найдена — проверь код',
  ROOM_FULL: `В комнате уже ${MAX_PLAYERS} игроков`,
  NAME_TAKEN: 'Это имя уже занято в комнате',
};
