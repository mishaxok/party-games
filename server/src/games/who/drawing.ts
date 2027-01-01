// A step where players draw (sheets.ts), as in writing.ts. A card keeps it in its data.
import { countPoints, DRAWING_COLORS, DRAWING_LIMITS, DRAWING_WIDTHS, isPackedPoints, type Drawing, type DrawingEntry, type DrawingLine } from '@party/shared';
import { finishedOf, latestOf, newSheets, saveDraft, sendWork, type Sheets } from './sheets.js';

export type Sketching = Sheets<Drawing>;
export { isSent as isDrawn, makersOf as artistsOf, withoutMaker as withoutArtist } from './sheets.js';
export const newSketching = (playerIds: readonly string[]): Sketching => newSheets(playerIds);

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

/** What is drawn so far, maybe nothing. null: it can't be that. */
export function saveSketch(sketching: Sketching, playerId: string, value: unknown): Sketching | null {
  const drawing = drawingOf(value);
  return drawing && saveDraft(sketching, playerId, drawing);
}

/** "Ready": there must be something in it. */
export function sendDrawing(sketching: Sketching, playerId: string, value: unknown): Sketching | null {
  const drawing = drawingOf(value);
  return drawing?.length ? sendWork(sketching, playerId, drawing) : null;
}

export const drawingsOf = (sketching: Sketching): Record<string, Drawing> => finishedOf(sketching, (drawing) => drawing.length === 0);

export function drawingEntryOf(sketching: Sketching, playerId: string | null): DrawingEntry | null {
  const latest = latestOf(sketching, playerId);
  return latest && { drawing: latest.work ?? [], ready: latest.ready };
}
