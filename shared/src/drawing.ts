// A drawing over a photo: not a picture but its lines, so it is small and looks the same on every screen.

/** A line has the number of its colour. New ones only at the end. */
export const DRAWING_COLORS = ['#000000', '#ffffff', '#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#8e24aa'] as const;
/** …and the number of its thickness: a share of the picture's width. */
export const DRAWING_WIDTHS = [0.01, 0.025, 0.06] as const;

export const DRAWING_LIMITS = {
  lines: 150,
  /** In all the lines together. */
  points: 2000,
} as const;
/** The biggest drawing as JSON. It follows from the limits (drawing.test.ts); a message to the server may be 32 KB. */
export const MAX_DRAWING_BYTES = 12 * 1024;

/** GET /api/drawings/:id, with the same key as the photos (`photoAuthorization`): a drawing of your room as JSON. The room's state has only the ids. */
export const DRAWINGS_API = '/api/drawings';

/** Shares of the picture's width and height, from 0 to 1. */
export interface DrawingPoint {
  x: number;
  y: number;
}

/** Colour, thickness, points (`packPoints`). One point is a dot. */
export type DrawingLine = readonly [color: number, width: number, points: string];
/** The later lines lie over the earlier ones. */
export type Drawing = readonly DrawingLine[];

/** While a player draws; only on their own phone. */
export interface DrawingEntry {
  drawing: Drawing;
  /** Sent, and not being changed. */
  ready: boolean;
}

/** A coordinate is two of these characters: 4096 steps, finer than any phone's screen. */
const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const STEPS = DIGITS.length ** 2 - 1;
const POINT_LENGTH = 4;

function packShare(share: number): string {
  const step = Math.round(Math.min(Math.max(share, 0), 1) * STEPS);
  return DIGITS[Math.floor(step / DIGITS.length)]! + DIGITS[step % DIGITS.length]!;
}

/** What is outside of the picture goes to its edge. */
export const packPoints = (points: readonly DrawingPoint[]): string => points.map(({ x, y }) => packShare(x) + packShare(y)).join('');

/** Only of what `packPoints` has made, or `isPackedPoints` has let through. */
export function unpackPoints(packed: string): DrawingPoint[] {
  const shareAt = (i: number) => (DIGITS.indexOf(packed[i]!) * DIGITS.length + DIGITS.indexOf(packed[i + 1]!)) / STEPS;
  return Array.from({ length: countPoints(packed) }, (_, i) => ({ x: shareAt(i * POINT_LENGTH), y: shareAt(i * POINT_LENGTH + 2) }));
}

export const countPoints = (packed: string): number => packed.length / POINT_LENGTH;

/** At least one point, and nothing else. Any such points are inside the picture. */
export const isPackedPoints = (value: unknown): value is string => typeof value === 'string' && value.length % POINT_LENGTH === 0 && /^[A-Za-z0-9_-]+$/.test(value);
