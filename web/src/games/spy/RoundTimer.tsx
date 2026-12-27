import { useEffect, useRef, useState } from 'react';
import type { RoundInfo } from '@party/shared';
import { useT } from '../../i18n';
import { timerCue } from '../../sound/cues';
import { playCue } from '../../sound/play';
import { formatRemaining, serverNow } from '../../room/clock';

const WARNING_MS = 60_000;

/** Countdown to the server's end time; every phone shows the same numbers. */
export function RoundTimer({ round }: { round: RoundInfo }) {
  const t = useT();
  const [now, setNow] = useState(serverNow);

  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), 250);
    return () => clearInterval(id);
  }, []);

  const remaining = round.endsAt - now;
  const timeUp = remaining <= 0;

  const before = useRef(remaining);
  useEffect(() => {
    const cue = timerCue(before.current, remaining);
    before.current = remaining;
    if (cue) playCue(cue);
  }, [remaining]);

  const share = Math.min(1, Math.max(0, remaining / round.durationMs));
  const state = timeUp ? 'up' : remaining <= WARNING_MS ? 'warning' : '';

  return (
    <div className={`timer ${state}`} role="timer" aria-live={timeUp ? 'assertive' : 'off'}>
      {timeUp ? (
        <>
          <p className="timer-value">{t.game.timeUp}</p>
          <p className="muted">{t.game.discuss}</p>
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
