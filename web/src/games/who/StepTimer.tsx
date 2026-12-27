import type { WhoStep } from '@party/shared';
import { formatRemaining } from '../../room/clock';
import { useWhoTexts } from './texts';

const WARNING_MS = 5000;

/** Counts down to the end of the step. One line: the question under it needs the room. */
export function StepTimer({ label, step, now }: { label: string; step: WhoStep; now: number }) {
  const { timeLeft } = useWhoTexts().game;
  if (step.endsAt === null || step.durationMs === null) return <p className="muted">{label}</p>;
  // A phone's clock may be a little off: never more than there is.
  const remaining = Math.min(step.durationMs, Math.max(0, step.endsAt - now));
  return (
    <div className={`step-timer timer ${remaining <= WARNING_MS ? 'warning' : ''}`}>
      <p className="step-timer-line">
        <span className="muted">{label}</span>
        <span className="timer-value" role="timer" aria-label={timeLeft}>
          {formatRemaining(remaining)}
        </span>
      </p>
      <div className="timer-bar" aria-hidden="true">
        <div style={{ width: `${(remaining / step.durationMs) * 100}%` }} />
      </div>
    </div>
  );
}
