import { useRef, useState } from 'react';
import { DRAWING_COLORS, DRAWING_WIDTHS, type Drawing, type DrawingEntry, type DrawingLine, type WhoStep } from '@party/shared';
import { Portrait } from './Portrait';
import { canUndo, eraseAll, pointsLeft, sketchOf, undo, withLine, type Sketch } from './sketch';
import { useWhoTexts } from './texts';
import { useDrafts } from './useDrafts';

interface Props {
  /** What the server has: after a reload the drawing begins with it, then this phone knows better. */
  entry: DrawingEntry;
  /** Whom to draw on: their photo, or their animal without one. */
  playerId: string;
  photo: string | null;
  /** What is on it already: neither "undo" nor "erase" touches it. */
  under?: Drawing;
  label: string;
  step: Pick<WhoStep, 'id' | 'endsAt'>;
  busy: boolean;
  /** Without a connection one can go on drawing: the drawing leaves when it is back. */
  connected: boolean;
  /** false: it never got there. */
  onDraft: (drawing: Drawing) => Promise<boolean>;
  /** false: the server hasn't taken it. */
  onSend: (drawing: Drawing) => Promise<boolean>;
}

/** Red and the middle one: seen on any photo. */
const [FIRST_COLOR, FIRST_WIDTH] = [DRAWING_COLORS.indexOf('#e53935'), 1];

/** Where players draw. Give it a new key with every new picture: it begins anew. */
export function DrawingPad({ entry, playerId, photo, under, label, step, busy, connected, onDraft, onSend }: Props) {
  const { drawing: text, writing } = useWhoTexts();
  const [sketch, setSketch] = useState(() => sketchOf(entry.drawing));
  const [color, setColor] = useState(FIRST_COLOR);
  const [width, setWidth] = useState(FIRST_WIDTH);
  /** Under the finger right now: it counts, too, if the time runs out. */
  const unfinished = useRef<DrawingLine>(null);
  const drafts = useDrafts<Drawing>(step, async (_step, drawing) => !busy && (await onDraft(drawing)));
  const { drawing } = sketch;
  const most = pointsLeft(drawing);

  function change(next: Sketch) {
    setSketch(next);
    drafts.current?.changed(next.drawing);
  }

  async function send() {
    if (drawing.length === 0 || busy || !connected) return;
    const whole = unfinished.current ? withLine(sketch, unfinished.current) : sketch;
    unfinished.current = null;
    setSketch(whole);
    drafts.current?.stop();
    if (!(await onSend(whole.drawing))) drafts.current?.changed(whole.drawing); // still only a draft
  }

  if (entry.ready) {
    return (
      <div className="message-box">
        <Portrait playerId={playerId} photo={photo} under={under} label={label} drawing={entry.drawing} />
        <p className="muted hint">{text.sent}</p>
        <button
          type="button"
          disabled={busy || !connected}
          onClick={() => {
            setSketch(sketchOf(entry.drawing));
            void onDraft(entry.drawing);
          }}
        >
          {writing.change}
        </button>
      </div>
    );
  }

  const pen = {
    color,
    width,
    most,
    onMove(line: DrawingLine) {
      unfinished.current = line;
      drafts.current?.changed([...drawing, line]);
    },
    onLine(line: DrawingLine) {
      unfinished.current = null;
      change(withLine(sketch, line));
    },
  };
  return (
    <div className="message-box drawing-pad">
      <Portrait playerId={playerId} photo={photo} under={under} label={label} drawing={drawing} pen={busy ? undefined : pen} />
      {/* One place for both: the tools must not jump from under the finger. */}
      <p className={most === 0 ? 'error hint' : 'muted hint'} role="status">
        {most === 0 ? text.full : text.hint}
      </p>
      <div className="inks" role="group" aria-label={text.color}>
        {DRAWING_COLORS.map((ink, i) => (
          <button key={ink} type="button" aria-label={text.colors[i]} aria-pressed={i === color} onClick={() => setColor(i)}>
            <span style={{ backgroundColor: ink }} />
          </button>
        ))}
      </div>
      <div className="inks widths" role="group" aria-label={text.width}>
        {DRAWING_WIDTHS.map((share, i) => (
          <button key={share} type="button" aria-label={text.widths[i]} aria-pressed={i === width} onClick={() => setWidth(i)}>
            <span />
          </button>
        ))}
      </div>
      <div className="word-tools">
        <button type="button" disabled={busy || !canUndo(sketch)} onClick={() => change(undo(sketch))}>
          {text.undo}
        </button>
        <button type="button" disabled={busy || drawing.length === 0} onClick={() => change(eraseAll(sketch))}>
          {text.eraseAll}
        </button>
      </div>
      <button type="button" className="primary" disabled={busy || !connected || drawing.length === 0} onClick={() => void send()}>
        {writing.ready}
      </button>
    </div>
  );
}
