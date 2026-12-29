import type { WhoMatches, WhoStep, WhoSyncCard } from '@party/shared';
import { act, useMoves } from './actions';
import { CardStep } from './CardStep';
import { TextAnswer } from './TextAnswer';
import { useWhoTexts } from './texts';

interface StepProps {
  card: WhoSyncCard;
  step: WhoStep;
  connected: boolean;
  line: string | null;
}

/** "Telepathy": both write, neither sees what the other does. */
export function SyncStep({ card, step, connected, line }: StepProps) {
  const { sync: text } = useWhoTexts();
  return (
    <CardStep card={card} step={step} hint={line ?? ''}>
      {(send, busy) =>
        card.entry && (
          <>
            <p className="muted hint">{text.write}</p>
            <TextAnswer entry={card.entry} step={step} busy={busy} connected={connected} onSend={send} />
          </>
        )
      }
    </CardStep>
  );
}

interface SameProps {
  card: WhoSyncCard;
  names: Record<string, string>;
  step: WhoStep;
  playerId: string;
}

/** The server knows words, not meanings: the two may agree that they have written the same. */
export function SayIsSame({ card, names, step, playerId }: SameProps) {
  const { sync: text } = useWhoTexts();
  const { busy, error, run } = useMoves();
  const { answers, same } = card.outcome ?? { answers: {}, same: [] };
  if (card.isMatch !== false || Object.keys(answers).length < 2) return null;
  const other = same.find((id) => id !== playerId);
  if (same.includes(playerId)) return <p className="muted hint">{text.waitsForOther}</p>;
  return (
    <>
      <button type="button" disabled={busy} onClick={() => void run(() => act({ type: 'same', step: step.id }))}>
        🤝 {text.isSame}
      </button>
      <p className="muted hint">{other ? text.otherSays(names[other] ?? '') : text.bothMust}</p>
      {error && <p className="error">{error}</p>}
    </>
  );
}

const VERDICTS = [40, 70, 90] as const;

/** 0…3: how well the two know one another. */
export const verdictOf = (percent: number): number => VERDICTS.filter((most) => percent > most).length;

/** At the end, for both together. */
export function SyncResult({ matches: { matched, cards } }: { matches: WhoMatches }) {
  const { sync: text } = useWhoTexts();
  if (cards === 0) return null; // they have left before the first reveal
  const percent = Math.round((100 * matched) / cards);
  return (
    <div className="card trip-text sync-result">
      <p className="sync-percent">{percent}%</p>
      <p className="result-personal">{text.verdicts[verdictOf(percent)]}</p>
      <p className="muted">{text.matches(matched, cards)}</p>
    </div>
  );
}
