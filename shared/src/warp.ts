// A face that is pulled and squeezed: not a new picture but a grid over the photo, always of the same small size.
import { countPoints, isPackedPoints, packPoints, type Drawing } from './drawing.js';

/** So many points in a row of the grid, and so many rows; the outer ones are on the edges of the picture. */
export const WARP_SIDE = 24;

/**
 * For every point of the grid, row by row: which place of the photo is seen there (`packPoints`). Between the
 * points it is in proportion. So nothing outside of the photo can be seen, whatever a phone sends.
 */
export type Warp = string;

/** The photo as it is. */
export const PLAIN_WARP: Warp = /* @__PURE__ */ packPoints(
  /* @__PURE__ */ Array.from({ length: WARP_SIDE ** 2 }, (_, i) => ({ x: (i % WARP_SIDE) / (WARP_SIDE - 1), y: Math.floor(i / WARP_SIDE) / (WARP_SIDE - 1) })),
);

export const isWarp = (value: unknown): value is Warp => isPackedPoints(value) && countPoints(value) === WARP_SIDE ** 2;

/** While a player does it; only on their own phone. */
export interface WarpEntry {
  warp: Warp;
  /** Sent, and not being changed. */
  ready: boolean;
}

/** What DRAWINGS_API gives by an id: the card knows which of the two it is. */
export type Artwork = Drawing | Warp;
