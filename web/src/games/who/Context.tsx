import type { WhoContextCard, WhoStep } from '@party/shared';
import { CardStep } from './CardStep';
import { TextAnswer } from './TextAnswer';
import { useWhoTexts } from './texts';

interface Props {
  card: WhoContextCard;
  names: Record<string, string>;
  step: WhoStep;
  connected: boolean;
  line: string | null;
}

/** First one's own answer, then a headline for somebody else's, then all the pairs. */
export function ContextStep({ card, names, step, connected, line }: Props) {
  const { context: text, quip, writing } = useWhoTexts();
  const { entry, quote, pairs, own, canVote, mine } = card;
  return (
    <CardStep card={card} step={step} hint={line ?? (mine !== null ? quip.voted : '')}>
      {(send, busy) => (
        <>
          {quote && (
            <>
              <p className="fact">«{quote.answer}»</p>
              <p className="muted hint">{text.said(names[quote.playerId] ?? '')}</p>
            </>
          )}
          {entry && (
            <>
              <p className="muted hint">{quote ? text.example : text.answer}</p>
              <TextAnswer entry={entry} labels={[quote ? text.label : writing.answer]} step={step} busy={busy} connected={connected} onSend={send} />
            </>
          )}
          {pairs && (
            <>
              <p className="muted hint">{canVote ? text.choose : text.watch}</p>
              <ul className="choice-list wide">
                {pairs.map(({ headline, answer, victimId }, i) => {
                  const isOwn = own.includes(i);
                  return (
                    <li key={i}>
                      <button
                        type="button"
                        className={isOwn ? 'own-joke' : mine === i ? 'selected' : ''}
                        aria-pressed={mine === i}
                        disabled={busy || !canVote || isOwn}
                        onClick={() => void send(i)}
                      >
                        <PairText headline={headline} answer={answer} name={names[victimId] ?? ''} note={isOwn ? text.yours : ''} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </>
      )}
    </CardStep>
  );
}

/** A headline, and under it the answer it makes fun of, with the name of whoever has said it. */
export function PairText({ headline, answer, name, note = '' }: { headline: string; answer: string; name: string; note?: string }) {
  return (
    <span className="pair-text">
      <b>{headline}</b>
      <span>
        «{answer}» — {name}
      </span>
      {note && <span className="small">({note})</span>}
    </span>
  );
}
