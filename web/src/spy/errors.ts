// What came of asking the server for something: its answer, or a client-side timeout when it never
// came. The texts of the errors are in i18n (errors).
import type { DeleteCompanyResult, GameActionResult, PinRoomResult, UpdateSettingsResult } from '@party/shared';

type NoResponse = { ok: false; error: 'NO_RESPONSE' };

export type PinOutcome = PinRoomResult | NoResponse;
export type DeleteCompanyOutcome = DeleteCompanyResult | NoResponse;
export type SettingsOutcome = UpdateSettingsResult | NoResponse;
export type GameOutcome = GameActionResult | NoResponse;
