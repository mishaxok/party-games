import type { WhoStep } from '@party/shared';
import { formatRemaining } from '../../room/clock';
import { useWhoTexts } from './texts';

const WARNING_MS = 5000;

/** Counts down to the end of the step, if it has one. */
export function StepTimer({ step, now }: { step: WhoStep; now: number }) {
  const { timeLeft } = useWhoTexts().game;
  if (step.endsAt === null || step.durationMs === null) return null;
  // A phone's clock may be a little off: never more than there is.
  const remaining = Math.min(step.durationMs, Math.max(0, step.endsAt - now));
  return (
    <div className={`timer ${remaining <= WARNING_MS ? 'warning' : ''}`} role="timer" aria-label={timeLeft}>
      <p className="timer-value">{formatRemaining(remaining)}</p>
      <div className="timer-bar" aria-hidden="true">
        <div style={{ width: `${(remaining / step.durationMs) * 100}%` }} />
      </div>
    </div>
  );
}
