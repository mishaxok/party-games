import type { WhoQuipCard, WhoStep } from '@party/shared';
import { act, useMoves } from './actions';
import { TextAnswer } from './TextAnswer';
import { useWhoTexts } from './texts';

interface Props {
  card: WhoQuipCard;
  step: WhoStep;
  connected: boolean;
  line: string | null;
}

/** Under the task: first everybody writes, then the votes for the jokes of each battle. */
export function QuipStep({ card, step, connected, line }: Props) {
  const { game, quip: text } = useWhoTexts();
  const { busy, error, run } = useMoves();
  const { entry, battle } = card;

  async function send(answer: string[] | number): Promise<boolean> {
    let taken = false;
    await run(async () => {
      const outcome = await act({ type: 'answer', step: step.id, answer });
      taken = outcome.ok;
      return outcome;
    });
    return taken;
  }

  return (
    <>
      {entry && (
        <>
          <p className="muted hint">{entry.texts.length === 3 ? text.writeThree : text.write}</p>
          <TextAnswer entry={entry} labels={card.ownTasks ?? undefined} step={step} busy={busy} connected={connected} onSend={send} />
        </>
      )}
      {battle && <Jokes card={card} battle={battle} busy={busy} onVote={(i) => void send(i)} />}
      <div className="action-bar trip-bottom">
        <p className="round-label" role="status">
          {game.answered(card.answered.count, card.answered.total)}
        </p>
        <p className="muted hint">{line ?? (battle && card.mine !== null ? text.voted : '')}</p>
        {error && <p className="error">{error}</p>}
      </div>
    </>
  );
}

/** A joke of three answers: one after another, the last one is what it was all for. */
export function JokeText({ joke, atOnce = false }: { joke: string; atOnce?: boolean }) {
  const lines = joke.split('\n');
  if (lines.length === 1) return joke;
  return (
    <span className="joke-lines">
      {lines.map((line, i) => (
        <span key={i} className={atOnce ? '' : 'joke-line'} style={atOnce ? undefined : { animationDelay: `${i * 1.5}s` }}>
          {i + 1}. {line}
        </span>
      ))}
    </span>
  );
}

/** Whose joke it is and its votes: in the same line, or under a joke of three answers. */
function JokeNote({ parts }: { parts: (string | false | null)[] }) {
  const note = parts.filter(Boolean).join(' · ');
  return note && <span className="joke-note"> {note}</span>;
}

/** Without names. Those whose battle it is only watch, unless there is nobody else to vote. */
function Jokes({
  card,
  battle,
  busy,
  onVote,
}: {
  card: WhoQuipCard;
  battle: NonNullable<WhoQuipCard['battle']>;
  busy: boolean;
  onVote: (joke: number) => void;
}) {
  const { game, quip: text } = useWhoTexts();
  const { jokes, own, canVote, counts } = battle;
  const about = !canVote ? text.watch : own === null ? text.choose : text.chooseThree;
  return (
    <>
      <p className={canVote ? 'muted hint' : 'turn me'}>{about}</p>
      <ul className="choice-list wide">
        {jokes.map((joke, i) => (
          <li key={i}>
            <button
              type="button"
              className={i === own ? 'own-joke' : card.mine === i ? 'selected' : ''}
              aria-pressed={card.mine === i}
              disabled={busy || !canVote || i === own}
              onClick={() => onVote(i)}
            >
              <JokeText joke={joke} />
              <JokeNote parts={[i === own && `(${text.yours})`, counts && game.votes(counts[i]!)]} />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
