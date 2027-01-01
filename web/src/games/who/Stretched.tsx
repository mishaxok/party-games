// A player's photo, or their animal if there is none, pulled and squeezed. With a `hand` it can be changed.
import { useContext, useEffect, useMemo, useRef, type PointerEvent } from 'react';
import type { DrawingPoint, Warp } from '@party/shared';
import { Avatars } from './Avatar';
import { AnimalBackground, PhotoBackground, type Background } from './Portrait';
import { gridOf, paintStretched, stretched, warpOf, type Grid, type StretchTool } from './stretch';

export interface Hand {
  tool: StretchTool;
  /** The face so far, while the finger is down. */
  onMove: (warp: Warp) => void;
  /** The finger is up. */
  onDone: (warp: Warp) => void;
}

interface SheetProps {
  label: string;
  warp: Warp;
  hand?: Hand;
}

interface Props extends SheetProps {
  playerId: string;
  /** The id of their photo; null: they have none. */
  photo: string | null;
}

export function Stretched({ playerId, photo, ...sheet }: Props) {
  const avatar = useContext(Avatars)[playerId] ?? 0;
  const show = (background: Background | null) => <Sheet background={background} {...sheet} />;
  if (photo === null) return <AnimalBackground avatar={avatar}>{show}</AnimalBackground>;
  return (
    <PhotoBackground id={photo} label={sheet.label}>
      {show}
    </PhotoBackground>
  );
}

/** The longer side: as the photos themselves have it. */
const SIDE = 720;
/** …while a finger moves: every pixel is counted here, and a slow phone has to keep up. */
const MOVING_SIDE = 360;

const sizeFor = ({ width, height }: { width: number; height: number }, side: number) => {
  const scale = side / Math.max(width, height);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
};

/** A canvas that is never on the screen. (An OffscreenCanvas would leave out older iPhones.) */
function sheetOf(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width, height];
  return canvas;
}

interface Touch {
  /** Only this finger counts; the others do nothing. */
  pointerId: number;
  at: DrawingPoint;
  /** Since the last picture. */
  move: DrawingPoint;
  time: number;
  grid: Grid;
}

function Sheet({ background, label, warp, hand }: SheetProps & { background: Background | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const touch = useRef<Touch>(null);
  const frame = useRef(0);
  const grid = useMemo(() => gridOf(warp), [warp]);

  const photo = useMemo(() => {
    if (!background) return null;
    const { width, height } = sizeFor(background, SIDE);
    const sheet = sheetOf(width, height).getContext('2d', { willReadFrequently: true });
    sheet?.drawImage(background, 0, 0, width, height);
    return sheet?.getImageData(0, 0, width, height) ?? null;
  }, [background]);

  /** Reused: a new one for every frame would keep a phone busy with the memory alone. */
  const small = useMemo(() => {
    if (!photo) return null;
    const { width, height } = sizeFor(photo, MOVING_SIDE);
    return { sheet: sheetOf(width, height), pixels: new ImageData(width, height) };
  }, [photo]);

  function paint(now: Grid, moving: boolean) {
    const pen = canvas.current?.getContext('2d');
    if (!pen || !photo || !small) return;
    if (!moving) {
      const whole = new ImageData(photo.width, photo.height);
      paintStretched(photo, now, whole);
      return pen.putImageData(whole, 0, 0);
    }
    paintStretched(photo, now, small.pixels);
    small.sheet.getContext('2d')?.putImageData(small.pixels, 0, 0);
    pen.drawImage(small.sheet, 0, 0, photo.width, photo.height);
  }

  useEffect(() => {
    if (canvas.current && photo) [canvas.current.width, canvas.current.height] = [photo.width, photo.height];
  }, [photo]);
  useEffect(() => {
    if (!touch.current) paint(grid, false);
  }, [photo, grid]);

  function step(now: number) {
    const held = touch.current;
    if (!held || !hand || !photo) return;
    const seconds = Math.max(0, now - held.time) / 1000;
    if (hand.tool !== 'pull' || held.move.x !== 0 || held.move.y !== 0) {
      // Where the finger was: from there it has taken the face along.
      const from = { x: held.at.x - held.move.x, y: held.at.y - held.move.y };
      held.grid = stretched(held.grid, hand.tool, hand.tool === 'pull' ? from : held.at, hand.tool === 'pull' ? { move: held.move, seconds: 0 } : { move: { x: 0, y: 0 }, seconds }, photo.height / photo.width);
      held.move = { x: 0, y: 0 };
      paint(held.grid, true);
      hand.onMove(warpOf(held.grid));
    }
    held.time = now;
  }
  const latest = useRef(step);
  latest.current = step;

  function go(now: number) {
    latest.current(now);
    if (touch.current) frame.current = requestAnimationFrame(go);
  }
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const canChange = hand !== undefined;
  useEffect(() => {
    if (!canChange) touch.current = null;
  }, [canChange]);

  function placeOf(e: PointerEvent<HTMLCanvasElement>): DrawingPoint {
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - left) / width, y: (e.clientY - top) / height };
  }

  function onDown(e: PointerEvent<HTMLCanvasElement>) {
    if (!photo || touch.current || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    touch.current = { pointerId: e.pointerId, at: placeOf(e), move: { x: 0, y: 0 }, time: performance.now(), grid };
    frame.current = requestAnimationFrame(go);
  }

  function onMove(e: PointerEvent<HTMLCanvasElement>) {
    const held = touch.current;
    if (held?.pointerId !== e.pointerId) return;
    const at = placeOf(e);
    held.move = { x: held.move.x + at.x - held.at.x, y: held.move.y + at.y - held.at.y };
    held.at = at;
  }

  /** A cancelled touch (a call, a notification) counts, too: "undo" is near. */
  function onUp(e: PointerEvent<HTMLCanvasElement>) {
    if (touch.current?.pointerId !== e.pointerId) return;
    step(performance.now());
    cancelAnimationFrame(frame.current);
    const done = touch.current.grid;
    touch.current = null;
    paint(done, false);
    hand?.onDone(warpOf(done));
  }

  return (
    <canvas
      ref={canvas}
      className={canChange ? 'photo paper' : 'photo'}
      role="img"
      aria-label={label}
      {...(canChange && { onPointerDown: onDown, onPointerMove: onMove, onPointerUp: onUp, onPointerCancel: onUp })}
    />
  );
}
