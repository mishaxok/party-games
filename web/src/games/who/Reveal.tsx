// Who answered what. What moves here is only CSS (index.css, "the reveal"): everything is on the
// page at once, and a phone set to less motion shows it at once too.
import type { ReactNode } from 'react';
import type { WhoCard, WhoHeroCard, WhoVoteCard } from '@party/shared';
import { Avatar } from './Avatar';
import { useWhoTexts } from './texts';

interface Props<Card> {
  card: Card;
  names: Record<string, string>;
  playerId: string;
}

export function CardReveal({ card, ...props }: Props<WhoCard>) {
  return card.type === 'vote' ? <VoteReveal card={card} {...props} /> : <HeroReveal card={card} {...props} />;
}

/** Everybody who gave this answer flies in to it, one after another. */
function Chosen({
  answers,
  answer,
  names,
  jokers,
}: {
  answers: Record<string, string | number>;
  answer: string | number;
  names: Record<string, string>;
  jokers: string[] | null;
}) {
  const ids = Object.keys(answers);
  return (
    <span className="chips">
      {ids.map(
        (id, i) =>
          answers[id] === answer && (
            <span key={id} className="chip fly-in" style={{ animationDelay: `${i * 80}ms` }}>
              <Avatar id={id} />
              <span>
                {names[id]}
                {jokers?.includes(id) && ' 🃏'}
              </span>
            </span>
          ),
      )}
    </span>
  );
}

function VoteReveal({ card, names, playerId }: Props<WhoVoteCard>) {
  const text = useWhoTexts().game;
  const { votes, jokers, mine } = card;
  const rows = card.candidates
    .map((id) => ({ id, count: card.counts?.[id] ?? 0 }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count);
  if (rows.length === 0) return <p className="muted hint">{text.nobodyVoted}</p>;
  const most = rows[0]!.count;
  // Everybody was named once: there is nobody to show bigger than the others.
  const hasLeader = most > 1 || rows.length === 1;
  const agreed = votes && mine !== null ? Object.keys(votes).filter((id) => id !== playerId && votes[id] === mine) : null;
  return (
    <>
      <ul className="players reveal">
        {rows.map(({ id, count }) => {
          const leads = hasLeader && count === most;
          return (
            <li key={id} className={leads ? 'leader' : ''}>
              <span className="reveal-name">
                <Avatar id={id} big={leads} />
                <b>{names[id]}</b>
                <span className="badge">{text.votes(count)}</span>
              </span>
              {votes && <Chosen answers={votes} answer={id} names={names} jokers={jokers} />}
            </li>
          );
        })}
      </ul>
      <MyPoints card={card} playerId={playerId}>
        {agreed && (agreed.length > 0 ? text.agreed(agreed.map((id) => names[id]).join(', ')) : text.nobodyAgreed)}
      </MyPoints>
    </>
  );
}

function HeroReveal({ card, names, playerId }: Props<WhoHeroCard>) {
  const text = useWhoTexts().game;
  const { truth, jokers } = card;
  if (card.cancelled || !truth) {
    return (
      <>
        <p className="turn about-hero">
          <Avatar id={card.heroId} />
          <span>{text.cancelled}</span>
        </p>
        {card.joker?.mine && <p className="muted hint">🃏 {text.jokerBack}</p>}
      </>
    );
  }
  return (
    <>
      <p className="turn about-hero">
        <Avatar id={card.heroId} />
        <span>{text.heroChoice(names[card.heroId] ?? '')}</span>
      </p>
      <ul className="players reveal">
        {card.options.map((option, i) => (
          <li key={i} className={truth.answer === i ? 'hero-answer' : ''}>
            <span className={card.pictures ? 'reveal-name picture' : 'reveal-name'}>
              <span className="reveal-option">{option}</span>
              {truth.answer === i && <span className="later">✅</span>}
            </span>
            <Chosen answers={truth.guesses} answer={i} names={names} jokers={jokers} />
          </li>
        ))}
      </ul>
      {/* Not before the answer: the points would give it away. */}
      <div className="later">
        <MyPoints card={card} playerId={playerId} />
      </div>
    </>
  );
}

/** What the card has brought this player, and what became of their joker. */
function MyPoints({ card, playerId, children }: { card: WhoCard; playerId: string; children?: ReactNode }) {
  const text = useWhoTexts().game;
  if (!card.points) return <p className="muted hint">{text.pointsLater}</p>;
  const points = card.points[playerId] ?? 0;
  return (
    <div className="my-points" role="status">
      {children && <p className="muted">{children}</p>}
      <p className="result-personal">{text.points(points > 0 ? `+${points}` : '0')}</p>
      {card.jokers?.includes(playerId) && <p className="joker-result pop">🃏 {points > 0 ? text.jokerWon : text.jokerLost}</p>}
    </div>
  );
}
