// A step where players pull and squeeze a face (sheets.ts). A card keeps it in its data.
import { isWarp, PLAIN_WARP, type Warp, type WarpEntry } from '@party/shared';
import { finishedOf, latestOf, newSheets, saveDraft, sendWork, type Sheets } from './sheets.js';

export type Warping = Sheets<Warp>;
export { isSent as isWarped, makersOf as warpersOf, withoutMaker as withoutWarper } from './sheets.js';
export const newWarping = (playerIds: readonly string[]): Warping => newSheets(playerIds);

const isPlain = (warp: Warp): boolean => warp === PLAIN_WARP;

/** `value` is as the phone sent it, anything. null: it can't be that. */
export const saveWarp = (warping: Warping, playerId: string, value: unknown): Warping | null => (isWarp(value) ? saveDraft(warping, playerId, value) : null);

/** "Ready": something must have been changed. */
export const sendWarp = (warping: Warping, playerId: string, value: unknown): Warping | null =>
  (isWarp(value) && !isPlain(value) ? sendWork(warping, playerId, value) : null);

export const warpsOf = (warping: Warping): Record<string, Warp> => finishedOf(warping, isPlain);

export function warpEntryOf(warping: Warping, playerId: string | null): WarpEntry | null {
  const latest = latestOf(warping, playerId);
  return latest && { warp: latest.work ?? PLAIN_WARP, ready: latest.ready };
}
