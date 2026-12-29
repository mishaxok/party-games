import type { WhoFinalCard, WhoStep } from '@party/shared';
import { Avatar } from './Avatar';
import { CardStep } from './CardStep';
import { Chosen } from './Chosen';
import { TextAnswer } from './TextAnswer';
import { useWhoTexts } from './texts';

interface Props {
  card: WhoFinalCard;
  names: Record<string, string>;
  step: WhoStep;
  playerId: string;
  connected: boolean;
  line: string | null;
}

const plain = (text: string) => text.trim().toLowerCase();
const hasSame = (texts: string[]) => {
  const written = texts.map(plain).filter((text) => text !== '');
  return new Set(written).size < written.length;
};

/** The final: first everybody writes two truths and a lie, then the others look for the lie of each. */
export function FinalStep({ card, names, step, playerId, connected, line }: Props) {
  const { final: text, truth, game } = useWhoTexts();
  const { entry, turn, watching, mine } = card;
  return (
    <CardStep card={card} step={step} hint={line ?? (mine !== null ? truth.chosen : '')}>
      {(send, busy) => (
        <>
          {entry && (
            <TextAnswer
              entry={entry}
              labels={[text.truth(1), text.truth(2), text.lie]}
              problem={(texts) => (hasSame(texts) ? text.same : '')}
              step={step}
              busy={busy}
              connected={connected}
              onSend={send}
            />
          )}
          {turn && (
            <p className={turn.authorId === playerId ? 'turn me about-hero' : 'turn about-hero'}>
              <Avatar id={turn.authorId} />
              <span>{turn.authorId === playerId ? text.aboutYou : text.about(names[turn.authorId] ?? '')}</span>
            </p>
          )}
          {turn && watching && (
            <ul className="players reveal">
              {turn.statements.map((statement, i) => (
                <li key={i}>
                  <span className="reveal-name">
                    <b>{statement}</b>
                    <span className="badge">{game.votes(watching.counts[i]!)}</span>
                  </span>
                  {watching.choices && <Chosen answers={watching.choices} answer={i} names={names} jokers={null} />}
                </li>
              ))}
            </ul>
          )}
          {turn && !watching && (
            <ul className="choice-list wide">
              {turn.statements.map((statement, i) => (
                <li key={i}>
                  <button type="button" className={mine === i ? 'selected' : ''} aria-pressed={mine === i} disabled={busy} onClick={() => void send(i)}>
                    {statement}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </CardStep>
  );
}
