// A player's photo, or their animal if there is none, with a drawing over it. With a `pen` it can be drawn on.
import { useContext, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { DRAWING_COLORS, DRAWING_WIDTHS, unpackPoints, WHO_AVATARS, type Drawing, type DrawingLine } from '@party/shared';
import { RoomPhoto } from '../../photos/Picture';
import { avatarColor, Avatars } from './Avatar';
import { follow, lineFrom, NEW_TRACE, type Trace } from './sketch';

export interface Pen {
  /** Numbers in DRAWING_COLORS and DRAWING_WIDTHS. */
  color: number;
  width: number;
  /** How many points a line may have; 0: no more lines. */
  most: number;
  /** The line so far, after every move of the finger. */
  onMove: (line: DrawingLine) => void;
  /** The finger is up, or the line can't be longer. */
  onLine: (line: DrawingLine) => void;
}

interface SheetProps {
  label: string;
  /** What others have drawn already: it lies under the drawing. */
  under?: Drawing;
  drawing: Drawing;
  pen?: Pen;
}

interface Props extends SheetProps {
  playerId: string;
  /** The id of their photo; null: they have none. */
  photo: string | null;
}

export function Portrait({ playerId, photo, ...sheet }: Props) {
  const avatar = useContext(Avatars)[playerId] ?? 0;
  const show = (background: Background | null) => <Sheet background={background} {...sheet} />;
  if (photo === null) return <AnimalBackground avatar={avatar}>{show}</AnimalBackground>;
  return (
    <PhotoBackground id={photo} label={sheet.label}>
      {show}
    </PhotoBackground>
  );
}

/** The longer side of the canvas: a small photo gets sharp lines, too. */
const SIDE = 1080;
/** …of those only to look at: a dozen of them are on the screen at once. */
const SMALL_SIDE = 720;

/** What lies under everything else. */
export type Background = ImageBitmap | HTMLCanvasElement;
const NOTHING: Drawing = [];

/** null: on its way. */
type Show = (background: Background | null) => ReactNode;

export function PhotoBackground({ id, label, children }: { id: string; label: string; children: Show }) {
  return (
    <RoomPhoto id={id} label={label}>
      {(blob) => <Decoded photo={blob}>{children}</Decoded>}
    </RoomPhoto>
  );
}

function Decoded({ photo, children }: { photo: Blob; children: Show }) {
  const [background, setBackground] = useState<ImageBitmap | null>(null);
  useEffect(() => {
    let picture: ImageBitmap | null = null;
    let gone = false;
    createImageBitmap(photo).then(
      (made) => {
        if (gone) return made.close();
        picture = made;
        setBackground(made);
      },
      () => undefined, // our own JPEG: nothing to say if a browser can't read it
    );
    return () => {
      gone = true;
      setBackground(null);
      picture?.close();
    };
  }, [photo]);
  return children(background);
}

export function AnimalBackground({ avatar, children }: { avatar: number; children: Show }) {
  const [background, setBackground] = useState<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [SIDE, SIDE];
    const pen = canvas.getContext('2d');
    if (!pen) return;
    pen.fillStyle = avatarColor(avatar);
    pen.fillRect(0, 0, SIDE, SIDE);
    pen.font = `${SIDE * 0.7}px sans-serif`;
    pen.fillStyle = '#000'; // for a phone whose emoji are plain letters
    // By what is really drawn: every phone's emoji have other margins.
    const animal = WHO_AVATARS[avatar]!;
    const { actualBoundingBoxLeft: left, actualBoundingBoxRight: right, actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = pen.measureText(animal);
    pen.fillText(animal, (SIDE + left - right) / 2, (SIDE + up - down) / 2);
    setBackground(canvas);
  }, [avatar]);
  return children(background);
}

function paint(canvas: HTMLCanvasElement, background: Background, ...layers: Drawing[]): void {
  const pen = canvas.getContext('2d');
  if (!pen) return;
  const { width, height } = canvas;
  pen.drawImage(background, 0, 0, width, height);
  [pen.lineCap, pen.lineJoin] = ['round', 'round'];
  for (const [color, thickness, packed] of layers.flat()) {
    const [first, ...rest] = unpackPoints(packed).map(({ x, y }) => ({ x: x * width, y: y * height }));
    if (!first) continue;
    pen.strokeStyle = pen.fillStyle = DRAWING_COLORS[color] ?? DRAWING_COLORS[0];
    pen.lineWidth = (DRAWING_WIDTHS[thickness] ?? DRAWING_WIDTHS[0]) * width;
    // A line without length isn't drawn at all: a dot has to be a circle.
    pen.beginPath();
    pen.arc(first.x, first.y, pen.lineWidth / 2, 0, 2 * Math.PI);
    pen.fill();
    pen.beginPath();
    pen.moveTo(first.x, first.y);
    for (const { x, y } of rest) pen.lineTo(x, y);
    pen.stroke();
  }
}

interface Stroke {
  /** Only this finger draws; the others do nothing. */
  pointerId: number;
  trace: Trace;
  line: DrawingLine;
}

function Sheet({ background, label, under = NOTHING, drawing, pen }: SheetProps & { background: Background | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stroke = useRef<Stroke>(null);
  const frame = useRef(0);

  const canDraw = pen !== undefined;
  const side = canDraw ? SIDE : SMALL_SIDE;
  useEffect(() => {
    const target = canvas.current;
    if (!target || !background) return;
    const scale = side / Math.max(background.width, background.height);
    [target.width, target.height] = [Math.round(background.width * scale), Math.round(background.height * scale)];
  }, [background, side]);

  function repaint() {
    if (canvas.current && background) paint(canvas.current, background, under, drawing, stroke.current ? [stroke.current.line] : NOTHING);
  }
  const latest = useRef(repaint);
  latest.current = repaint;
  useEffect(repaint, [background, side, under, drawing]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  useEffect(() => {
    if (!canDraw) stroke.current = null;
  }, [canDraw]);

  /** The finger went on. false: the line can't be that long. */
  function extend(target: HTMLCanvasElement, events: readonly { clientX: number; clientY: number }[], pointerId: number, before: Trace): boolean {
    if (!pen) return false;
    const { left, top, width, height } = target.getBoundingClientRect();
    const aspect = height / width;
    const trace = follow(before, events.map(({ clientX, clientY }) => ({ x: (clientX - left) / width, y: (clientY - top) / height })), aspect);
    const line = lineFrom(trace, pen.color, pen.width, aspect, pen.most);
    if (!line) return false;
    stroke.current = { pointerId, trace, line };
    pen.onMove(line);
    // Not oftener than the screen: some report a finger 240 times a second.
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => latest.current());
    return true;
  }

  function finish() {
    const done = stroke.current;
    stroke.current = null;
    if (done) pen?.onLine(done.line);
  }

  function onDown(e: PointerEvent<HTMLCanvasElement>) {
    if (!background || stroke.current || e.button !== 0) return;
    if (extend(e.currentTarget, [e], e.pointerId, NEW_TRACE)) e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onMove(e: PointerEvent<HTMLCanvasElement>) {
    const now = stroke.current;
    if (now?.pointerId !== e.pointerId) return;
    // A quick finger: the places it was at since the last event. (Old iPhones don't tell.)
    const between = e.nativeEvent.getCoalescedEvents?.() ?? [];
    if (!extend(e.currentTarget, between.length > 0 ? between : [e], e.pointerId, now.trace)) finish();
  }

  /** A cancelled line (a call, a notification) stays, too: "undo" is near. */
  const onUp = (e: PointerEvent<HTMLCanvasElement>) => stroke.current?.pointerId === e.pointerId && finish();

  return (
    <canvas
      ref={canvas}
      className={canDraw ? 'photo paper' : 'photo'}
      role="img"
      aria-label={label}
      {...(canDraw && { onPointerDown: onDown, onPointerMove: onMove, onPointerUp: onUp, onPointerCancel: onUp })}
    />
  );
}
