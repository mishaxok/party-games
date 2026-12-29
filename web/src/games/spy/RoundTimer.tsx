import { useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n';
import { timerCue } from '../../sound/cues';
import { playCue } from '../../sound/play';
import { formatRemaining, serverNow } from '../../room/clock';

const WARNING_MS = 60_000;

interface Props {
  /** Server time, ms. */
  endsAt: number;
  durationMs: number;
  /** What to do when the time is up. */
  upHint?: string;
}

/** Countdown to the server's end time; every phone shows the same numbers. */
export function RoundTimer({ endsAt, durationMs, upHint }: Props) {
  const t = useT();
  const [now, setNow] = useState(serverNow);

  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), 250);
    return () => clearInterval(id);
  }, []);

  // The phone's idea of the server's clock is a little off: never more than the whole time.
  const remaining = Math.min(durationMs, endsAt - now);
  const timeUp = remaining <= 0;

  const before = useRef(remaining);
  useEffect(() => {
    const cue = timerCue(before.current, remaining);
    before.current = remaining;
    if (cue) playCue(cue);
  }, [remaining]);

  const share = Math.min(1, Math.max(0, remaining / durationMs));
  const state = timeUp ? 'up' : remaining <= WARNING_MS ? 'warning' : '';

  return (
    <div className={`timer ${state}`} role="timer" aria-live={timeUp ? 'assertive' : 'off'}>
      {timeUp ? (
        <>
          <p className="timer-value">{t.game.timeUp}</p>
          {upHint && <p className="muted">{upHint}</p>}
        </>
      ) : (
        <p className="timer-value">{formatRemaining(remaining)}</p>
      )}
      <div className="timer-bar" aria-hidden="true">
        <div style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  );
}
