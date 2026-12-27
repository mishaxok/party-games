// The two cards: what to answer while the step is on, and who answered what after it.
import type { WhoCard, WhoHeroCard, WhoVoteCard } from '@party/shared';
import { useT } from '../../i18n';
import { useWhoTexts } from './texts';

interface ChoiceProps<Card> {
  card: Card;
  names: Record<string, string>;
  playerId: string;
  busy: boolean;
  onAnswer: (answer: string | number) => void;
}

export function CardChoice({ card, ...props }: ChoiceProps<WhoCard>) {
  return card.type === 'vote' ? <VoteChoice card={card} {...props} /> : <HeroChoice card={card} {...props} />;
}

function VoteChoice({ card, names, playerId, busy, onAnswer }: ChoiceProps<WhoVoteCard>) {
  const t = useT();
  const text = useWhoTexts().game;
  return (
    <>
      <p className="muted hint">{text.vote}</p>
      <ul className="choice-list">
        {card.candidates.map((id) => (
          <li key={id}>
            <button
              type="button"
              className={card.mine === id ? 'selected' : ''}
              aria-pressed={card.mine === id}
              disabled={busy}
              onClick={() => onAnswer(id)}
            >
              {names[id]}
              {id === playerId && ` ${t.you}`}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function HeroChoice({ card, names, playerId, busy, onAnswer }: ChoiceProps<WhoHeroCard>) {
  const text = useWhoTexts().game;
  return (
    <>
      <p className={card.heroId === playerId ? 'turn me' : 'turn'}>
        {card.heroId === playerId ? text.youAreHero : text.guessHero(names[card.heroId] ?? '')}
      </p>
      <ul className={card.pictures ? 'choice-list pictures' : 'choice-list wide'}>
        {card.options.map((option, i) => (
          <li key={i}>
            <button
              type="button"
              className={card.mine === i ? 'selected' : ''}
              aria-pressed={card.mine === i}
              disabled={busy}
              onClick={() => onAnswer(i)}
            >
              {option}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

export function CardReveal({ card, names }: { card: WhoCard; names: Record<string, string> }) {
  return card.type === 'vote' ? <VoteReveal card={card} names={names} /> : <HeroReveal card={card} names={names} />;
}

/** Who gave this answer, by name, with a joker beside those who played one. */
const whoChose = (
  answers: Record<string, string | number>,
  answer: string | number,
  names: Record<string, string>,
  jokers: string[] | null,
): string[] =>
  Object.keys(answers)
    .filter((id) => answers[id] === answer)
    .map((id) => `${names[id] ?? ''}${jokers?.includes(id) ? ' 🃏' : ''}`);

/** What the card has brought this player. */
export function MyPoints({ card, playerId }: { card: WhoCard; playerId: string }) {
  const text = useWhoTexts().game;
  if (card.cancelled) return card.joker?.mine ? <p className="muted hint">🃏 {text.jokerBack}</p> : null;
  if (!card.points) return <p className="muted hint">{text.pointsLater}</p>;
  const points = card.points[playerId] ?? 0;
  const withJoker = card.jokers?.includes(playerId) ?? false;
  return (
    <p className="result-personal">
      {withJoker && points === 0 ? `🃏 ${text.jokerLost}` : `${withJoker ? '🃏 ' : ''}${text.points(points > 0 ? `+${points}` : '0')}`}
    </p>
  );
}

function VoteReveal({ card, names }: { card: WhoVoteCard; names: Record<string, string> }) {
  const text = useWhoTexts().game;
  const rows = card.candidates
    .map((id) => ({ id, count: card.counts?.[id] ?? 0 }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count);
  if (rows.length === 0) return <p className="muted hint">{text.nobodyVoted}</p>;
  return (
    <ul className="players">
      {rows.map(({ id, count }) => (
        <li key={id}>
          <span>
            <b>{names[id]}</b>
            {card.votes && (
              <>
                <br />
                <span className="muted">← {whoChose(card.votes, id, names, card.jokers).join(', ')}</span>
              </>
            )}
          </span>
          <span className="badge">{text.votes(count)}</span>
        </li>
      ))}
    </ul>
  );
}

function HeroReveal({ card, names }: { card: WhoHeroCard; names: Record<string, string> }) {
  const text = useWhoTexts().game;
  const { truth } = card;
  if (card.cancelled || !truth) return <p className="turn">{text.cancelled}</p>;
  return (
    <>
      <p className="muted hint">{text.heroChoice(names[card.heroId] ?? '')}</p>
      <ul className="players">
        {card.options.map((option, i) => (
          <li key={i} className={truth.answer === i ? 'hero-answer' : ''}>
            <span>
              {truth.answer === i ? <b>✅ {option}</b> : option}
              <br />
              <span className="muted">← {whoChose(truth.guesses, i, names, card.jokers).join(', ') || text.nobodyGuessed}</span>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
