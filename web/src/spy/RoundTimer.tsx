import { useEffect, useRef, useState } from 'react';
import type { RoundInfo } from '@party/shared';
import { formatRemaining, serverNow } from './clock';

const WARNING_MS = 60_000;

/** Countdown to the server's end time; every phone shows the same numbers. */
export function RoundTimer({ round }: { round: RoundInfo }) {
  const [now, setNow] = useState(serverNow);
  const buzzed = useRef(false);

  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), 250);
    return () => clearInterval(id);
  }, []);

  const remaining = round.endsAt - now;
  const timeUp = remaining <= 0;

  useEffect(() => {
    // Buzz once when the time runs out (phones that support it).
    if (timeUp && !buzzed.current) {
      buzzed.current = true;
      navigator.vibrate?.([200, 100, 200]);
    }
  }, [timeUp]);

  const share = Math.min(1, Math.max(0, remaining / round.durationMs));
  const state = timeUp ? 'up' : remaining <= WARNING_MS ? 'warning' : '';

  return (
    <div className={`timer ${state}`} role="timer" aria-live={timeUp ? 'assertive' : 'off'}>
      {timeUp ? (
        <>
          <p className="timer-value">Время вышло! ⏰</p>
          <p className="muted">Обсудите, кто шпион</p>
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
