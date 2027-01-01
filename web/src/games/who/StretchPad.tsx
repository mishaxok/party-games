import { useRef, useState } from 'react';
import { PLAIN_WARP, type Warp, type WarpEntry, type WhoStep } from '@party/shared';
import { isPlain, STRETCH_TOOLS, stretchingOf, undoStretch, withWarp, type Stretching, type StretchTool } from './stretch';
import { Stretched } from './Stretched';
import { useWhoTexts } from './texts';
import { useDrafts } from './useDrafts';

interface Props {
  /** What the server has: after a reload the face begins with it, then this phone knows better. */
  entry: WarpEntry;
  /** Whose face it is: their photo, or their animal without one. */
  playerId: string;
  photo: string | null;
  label: string;
  step: Pick<WhoStep, 'id' | 'endsAt'>;
  busy: boolean;
  /** Without a connection one can go on: the face leaves when it is back. */
  connected: boolean;
  /** false: it never got there. */
  onDraft: (warp: Warp) => Promise<boolean>;
  /** false: the server hasn't taken it. */
  onSend: (warp: Warp) => Promise<boolean>;
}

/** Where players pull and squeeze their faces. Give it a new key with every new photo: it begins anew. */
export function StretchPad({ entry, playerId, photo, label, step, busy, connected, onDraft, onSend }: Props) {
  const { warp: text, writing, drawing } = useWhoTexts();
  const [stretching, setStretching] = useState(() => stretchingOf(entry.warp));
  const [tool, setTool] = useState<StretchTool>('pull');
  /** Under the finger right now: it counts, too, if the time runs out. */
  const unfinished = useRef<Warp>(null);
  const drafts = useDrafts<Warp>(step, async (_step, warp) => !busy && (await onDraft(warp)));
  const { warp, before } = stretching;

  function change(next: Stretching) {
    setStretching(next);
    drafts.current?.changed(next.warp);
  }

  async function send() {
    if (isPlain(warp) || busy || !connected) return;
    const whole = unfinished.current ? withWarp(stretching, unfinished.current) : stretching;
    unfinished.current = null;
    setStretching(whole);
    drafts.current?.stop();
    if (!(await onSend(whole.warp))) drafts.current?.changed(whole.warp); // still only a draft
  }

  if (entry.ready) {
    return (
      <div className="message-box">
        <Stretched playerId={playerId} photo={photo} label={label} warp={entry.warp} />
        <p className="muted hint">{text.sent}</p>
        <button
          type="button"
          disabled={busy || !connected}
          onClick={() => {
            setStretching(stretchingOf(entry.warp));
            void onDraft(entry.warp);
          }}
        >
          {writing.change}
        </button>
      </div>
    );
  }

  const hand = {
    tool,
    onMove(next: Warp) {
      unfinished.current = next;
      drafts.current?.changed(next);
    },
    onDone(next: Warp) {
      unfinished.current = null;
      change(withWarp(stretching, next));
    },
  };
  return (
    <div className="message-box drawing-pad">
      <Stretched playerId={playerId} photo={photo} label={label} warp={warp} hand={busy ? undefined : hand} />
      <p className="muted hint">{text.hint}</p>
      <div className="inks stretch-tools" role="group" aria-label={text.tool}>
        {STRETCH_TOOLS.map((one) => (
          <button key={one} type="button" aria-pressed={one === tool} onClick={() => setTool(one)}>
            {text.tools[one]}
          </button>
        ))}
      </div>
      <div className="word-tools">
        <button type="button" disabled={busy || before.length === 0} onClick={() => change(undoStretch(stretching))}>
          {drawing.undo}
        </button>
        <button type="button" disabled={busy || isPlain(warp)} onClick={() => change(withWarp(stretching, PLAIN_WARP))}>
          {text.reset}
        </button>
      </div>
      <button type="button" className="primary" disabled={busy || !connected || isPlain(warp)} onClick={() => void send()}>
        {writing.ready}
      </button>
    </div>
  );
}
