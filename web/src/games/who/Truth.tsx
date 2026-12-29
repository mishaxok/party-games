import type { WhoStep, WhoTruthCard } from '@party/shared';
import { CardStep } from './CardStep';
import { TextAnswer } from './TextAnswer';
import { useWhoTexts } from './texts';

interface Props {
  card: WhoTruthCard;
  step: WhoStep;
  connected: boolean;
  line: string | null;
}

/** Under the fact: first everybody writes a lie, then looks for the truth. */
export function TruthStep({ card, step, connected, line }: Props) {
  const { truth: text } = useWhoTexts();
  const { entry, options, own, mine } = card;
  return (
    <CardStep card={card} step={step} hint={line ?? (mine !== null ? text.chosen : '')}>
      {(send, busy) => (
        <>
          {entry && (
            <>
              {card.knew && !entry.ready ? <p className="turn">{text.knew}</p> : <p className="muted hint">{text.write}</p>}
              <TextAnswer entry={entry} labels={[text.lie(card.hint)]} step={step} busy={busy} connected={connected} onSend={send} />
            </>
          )}
          {options && (
            <>
              <p className="muted hint">{text.choose}</p>
              <ul className="choice-list wide">
                {options.map((option, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      className={i === own ? 'own-joke' : mine === i ? 'selected' : ''}
                      aria-pressed={mine === i}
                      disabled={busy || i === own}
                      onClick={() => void send(i)}
                    >
                      {option}
                      {i === own && ` (${text.yours})`}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </CardStep>
  );
}

/** What the reveal shows and when: the lies somebody has believed, the truth, and what nobody has chosen. */
export function revealOrder({ counts, truth }: NonNullable<WhoTruthCard['outcome']>): { shown: number[]; ignored: number[] } {
  const lies = counts.map((_, i) => i).filter((i) => i !== truth);
  const believed = lies.filter((i) => counts[i]! > 0).sort((a, b) => counts[a]! - counts[b]!);
  return { shown: [...believed, truth], ignored: lies.filter((i) => counts[i] === 0) };
}

/** Between two options on the reveal: enough to read who has believed what. */
export const TURN_SECONDS = 1.2;

/** From when all of it is on the screen: before that the narrator would give the truth away. */
export const revealSeconds = (outcome: NonNullable<WhoTruthCard['outcome']>) => revealOrder(outcome).shown.length * TURN_SECONDS;
