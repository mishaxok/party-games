// A step where players draw: what each has sent, and what is drawn but not sent yet (the draft), as in
// writing.ts. A card keeps it in its data. Secret: a player may see only their own (`drawingEntryOf`).
import { countPoints, DRAWING_COLORS, DRAWING_LIMITS, DRAWING_WIDTHS, isPackedPoints, type Drawing, type DrawingEntry, type DrawingLine } from '@party/shared';

interface Sheet {
  sent: Drawing | null;
  /** Newer than `sent`; null: nothing has been changed since. */
  draft: Drawing | null;
}

export interface Sketching {
  /** By player: everybody who is to draw. */
  sheets: Readonly<Record<string, Sheet>>;
}

export const newSketching = (playerIds: readonly string[]): Sketching => ({
  sheets: Object.fromEntries(playerIds.map((id) => [id, { sent: null, draft: null }])),
});

const sheetOf = ({ sheets }: Sketching, playerId: string | null): Sheet | null => (playerId !== null && Object.hasOwn(sheets, playerId) ? sheets[playerId]! : null);

export const artistsOf = ({ sheets }: Sketching): string[] => Object.keys(sheets);

/** Has sent the drawing and is not changing it. */
export function isDrawn(sketching: Sketching, playerId: string): boolean {
  const sheet = sheetOf(sketching, playerId);
  return sheet !== null && sheet.sent !== null && sheet.draft === null;
}

const isNumberIn = (list: readonly unknown[], value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) < list.length;

function lineOf(value: unknown): DrawingLine | null {
  if (!Array.isArray(value) || value.length !== 3) return null;
  const [color, width, points] = value as unknown[];
  return isNumberIn(DRAWING_COLORS, color) && isNumberIn(DRAWING_WIDTHS, width) && isPackedPoints(points) ? [color, width, points] : null;
}

/** What a phone sent, which may be anything, as a drawing, maybe an empty one; null: it is none. */
export function drawingOf(value: unknown): Drawing | null {
  if (!Array.isArray(value) || value.length > DRAWING_LIMITS.lines) return null;
  const lines: DrawingLine[] = [];
  let points = 0;
  for (const item of value as unknown[]) {
    const line = lineOf(item);
    if (!line) return null;
    points += countPoints(line[2]);
    if (points > DRAWING_LIMITS.points) return null;
    lines.push(line);
  }
  return lines;
}

function withSheet(sketching: Sketching, playerId: string, value: unknown, change: (sheet: Sheet, drawing: Drawing) => Sheet | null): Sketching | null {
  const sheet = sheetOf(sketching, playerId);
  const drawing = sheet && drawingOf(value);
  const changed = drawing && change(sheet, drawing);
  return changed && { ...sketching, sheets: { ...sketching.sheets, [playerId]: changed } };
}

/** What is drawn so far, maybe nothing. Whoever has sent their drawing is changing it now. null: it can't be that. */
export const saveSketch = (sketching: Sketching, playerId: string, value: unknown): Sketching | null =>
  withSheet(sketching, playerId, value, (sheet, draft) => ({ ...sheet, draft }));

/** "Ready": there must be something in it. */
export const sendDrawing = (sketching: Sketching, playerId: string, value: unknown): Sketching | null =>
  withSheet(sketching, playerId, value, (_sheet, sent) => (sent.length > 0 ? { sent, draft: null } : null));

/** The time is over: player id -> their drawing. A draft counts, unless it is empty: then what was sent before. Who has drawn nothing is not here. */
export function drawingsOf({ sheets }: Sketching): Record<string, Drawing> {
  return Object.fromEntries(
    Object.entries(sheets).flatMap(([id, { sent, draft }]) => {
      const drawing = draft?.length ? draft : sent;
      return drawing ? [[id, drawing]] : [];
    }),
  );
}

export const withoutArtist = (sketching: Sketching, playerId: string): Sketching => ({
  ...sketching,
  sheets: Object.fromEntries(Object.entries(sketching.sheets).filter(([id]) => id !== playerId)),
});

/** For this player's own phone, to go on after a reload; null: they are not drawing here. */
export function drawingEntryOf(sketching: Sketching, playerId: string | null): DrawingEntry | null {
  const sheet = sheetOf(sketching, playerId);
  return sheet && { drawing: sheet.draft ?? sheet.sent ?? [], ready: isDrawn(sketching, playerId!) };
}
