// A step where every player makes something, a drawing (drawing.ts) or a face (warping.ts): what each has sent,
// and what there is but is not sent yet (the draft). Secret: a player may see only their own (`latestOf`).

interface Sheet<Work> {
  sent: Work | null;
  /** Newer than `sent`; null: nothing has been changed since. */
  draft: Work | null;
}

export interface Sheets<Work> {
  /** By player: everybody who is to make one. */
  sheets: Readonly<Record<string, Sheet<Work>>>;
}

export const newSheets = <Work>(playerIds: readonly string[]): Sheets<Work> => ({
  sheets: Object.fromEntries(playerIds.map((id) => [id, { sent: null, draft: null }])),
});

const sheetOf = <Work>({ sheets }: Sheets<Work>, playerId: string | null): Sheet<Work> | null => (playerId !== null && Object.hasOwn(sheets, playerId) ? sheets[playerId]! : null);

export const makersOf = ({ sheets }: Sheets<unknown>): string[] => Object.keys(sheets);

/** Has sent it and is not changing it. */
export function isSent(all: Sheets<unknown>, playerId: string): boolean {
  const sheet = sheetOf(all, playerId);
  return sheet !== null && sheet.sent !== null && sheet.draft === null;
}

const withSheet = <Work>(all: Sheets<Work>, playerId: string, change: (sheet: Sheet<Work>) => Sheet<Work>): Sheets<Work> | null => {
  const sheet = sheetOf(all, playerId);
  return sheet && { ...all, sheets: { ...all.sheets, [playerId]: change(sheet) } };
};

/** What there is so far. Whoever has sent theirs is changing it now. null: this player makes nothing here. */
export const saveDraft = <Work>(all: Sheets<Work>, playerId: string, draft: Work): Sheets<Work> | null => withSheet(all, playerId, (sheet) => ({ ...sheet, draft }));

/** "Ready". */
export const sendWork = <Work>(all: Sheets<Work>, playerId: string, sent: Work): Sheets<Work> | null => withSheet(all, playerId, () => ({ sent, draft: null }));

/** The time is over: player id -> theirs. A draft counts, unless it is empty: then what was sent before. Who has made nothing is not here. */
export function finishedOf<Work>({ sheets }: Sheets<Work>, isEmpty: (work: Work) => boolean): Record<string, Work> {
  return Object.fromEntries(
    Object.entries(sheets).flatMap(([id, { sent, draft }]) => {
      const work = draft !== null && !isEmpty(draft) ? draft : sent;
      return work === null ? [] : [[id, work]];
    }),
  );
}

export const withoutMaker = <Work>(all: Sheets<Work>, playerId: string): Sheets<Work> => ({
  ...all,
  sheets: Object.fromEntries(Object.entries(all.sheets).filter(([id]) => id !== playerId)),
});

/** For this player's own phone, to go on after a reload; null: they make nothing here. */
export function latestOf<Work>(all: Sheets<Work>, playerId: string | null): { work: Work | null; ready: boolean } | null {
  const sheet = sheetOf(all, playerId);
  return sheet && { work: sheet.draft ?? sheet.sent, ready: isSent(all, playerId!) };
}
