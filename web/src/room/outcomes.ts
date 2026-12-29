// What came of asking the server for something: its answer, or a client-side timeout when it never
// came. The texts of the errors are in i18n (errors).
import type { DeleteCompanyResult, PinRoomResult, RoomActionErrorCode, SetGameResult, UpdateSettingsResult } from '@party/shared';

export type NoResponse = { ok: false; error: 'NO_RESPONSE' };

export type PinOutcome = PinRoomResult | NoResponse;
export type DeleteCompanyOutcome = DeleteCompanyResult | NoResponse;
export type SetGameOutcome = SetGameResult | NoResponse;
export type SettingsOutcome = UpdateSettingsResult | NoResponse;
/** `Reason`: the game's own reasons to refuse a move; the start of a game has none. */
export type MoveOutcome<Reason extends string = never> =
  | { ok: true }
  | { ok: false; error: RoomActionErrorCode | Reason }
  | NoResponse;

/** The server's answer, or NO_RESPONSE if it never came. */
export async function answerOf<Result>(send: () => Promise<Result>): Promise<Result | NoResponse> {
  try {
    return await send();
  } catch {
    return { ok: false, error: 'NO_RESPONSE' };
  }
}
