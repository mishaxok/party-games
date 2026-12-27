import type { AdultCheck } from '@party/shared';
import { act, useMoves } from './actions';
import { useWhoTexts } from './texts';

/** 18+: everybody agrees for themselves, and sees only how many have. */
export function AdultPanel({ adults }: { adults: AdultCheck }) {
  const text = useWhoTexts().adults;
  const { busy, error, run } = useMoves();
  return (
    <section className="card" aria-label={text.title}>
      <h2>{text.title}</h2>
      <p className="muted hint-left">{text.about}</p>
      {adults.mine ? (
        <p>{text.mine}</p>
      ) : (
        <button type="button" className="primary" disabled={busy} onClick={() => void run(() => act({ type: 'confirmAdult' }))}>
          {text.confirm}
        </button>
      )}
      <p className="muted">{text.count(adults.confirmed, adults.total)}</p>
      {error && <p className="error">{error}</p>}
    </section>
  );
}
