import type { WhoBattle, WhoQuipCard, WhoStep } from '@party/shared';
import { CardStep } from './CardStep';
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
  const { quip: text } = useWhoTexts();
  const { entry, battle } = card;
  return (
    <CardStep card={card} step={step} hint={line ?? (battle && card.mine !== null ? text.voted : '')}>
      {(send, busy) => (
        <>
          {entry && (
            <>
              <p className="muted hint">{entry.texts.length === 3 ? text.writeThree : text.write}</p>
              <TextAnswer entry={entry} labels={card.ownTasks ?? undefined} step={step} busy={busy} connected={connected} onSend={send} />
            </>
          )}
          {battle && <Jokes mine={card.mine} battle={battle} busy={busy} onVote={(i) => void send(i)} />}
        </>
      )}
    </CardStep>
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
export function Jokes({
  mine,
  battle,
  busy,
  onVote,
}: {
  /** Your vote. */
  mine: number | null;
  battle: WhoBattle;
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
              className={i === own ? 'own-joke' : mine === i ? 'selected' : ''}
              aria-pressed={mine === i}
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
