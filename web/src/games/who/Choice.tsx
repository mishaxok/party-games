// What to press while the answers are secret.
import type { WhoHeroCard, WhoVoteCard } from '@party/shared';
import { useT } from '../../i18n';
import { Avatar } from './Avatar';
import { useWhoTexts } from './texts';

interface ChoiceProps<Card> {
  card: Card;
  names: Record<string, string>;
  playerId: string;
  busy: boolean;
  onAnswer: (answer: string | number) => void;
}

/** Cards that are answered by pressing a button, once. */
export type ChoiceCard = WhoVoteCard | WhoHeroCard;

export function CardChoice({ card, ...props }: ChoiceProps<ChoiceCard>) {
  return card.type === 'vote' ? <VoteChoice card={card} {...props} /> : <HeroChoice card={card} {...props} />;
}

function VoteChoice({ card, ...props }: ChoiceProps<WhoVoteCard>) {
  const text = useWhoTexts().game;
  return (
    <>
      <p className="muted hint">{text.vote}</p>
      <NameList card={card} {...props} />
    </>
  );
}

/** The players to choose one from. */
export function NameList({ card, names, playerId, busy, onAnswer }: ChoiceProps<Pick<WhoVoteCard, 'candidates' | 'mine'>>) {
  const t = useT();
  return (
    <ul className="choice-list">
      {card.candidates.map((id) => (
        <li key={id}>
          <button
            type="button"
            className={card.mine === id ? 'named selected' : 'named'}
            aria-pressed={card.mine === id}
            disabled={busy}
            onClick={() => onAnswer(id)}
          >
            <Avatar id={id} />
            <span>
              {names[id]}
              {id === playerId && ` ${t.you}`}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function HeroChoice({ card, names, playerId, busy, onAnswer }: ChoiceProps<WhoHeroCard>) {
  const text = useWhoTexts().game;
  const isMe = card.heroId === playerId;
  return (
    <>
      <p className={isMe ? 'turn me about-hero' : 'turn about-hero'}>
        <Avatar id={card.heroId} />
        <span>{isMe ? text.youAreHero : text.guessHero(names[card.heroId] ?? '')}</span>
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
