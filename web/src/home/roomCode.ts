import { ROOM_CODE_LENGTH } from '@party/shared';

const CODE = new RegExp(`^[A-Z]{${ROOM_CODE_LENGTH}}$`);

/** What was typed or pasted as a room's code: " abcd " → "ABCD". null: no room can have such a code. */
export function parseRoomCode(typed: string): string | null {
  const code = typed.trim().toUpperCase();
  return CODE.test(code) ? code : null;
}
