// Who answered what. What moves here is only CSS (index.css, "the reveal"): everything is on the
// page at once, and a phone set to less motion shows it at once too.
import type { ReactNode } from 'react';
import type { WhoCard, WhoContextCard, WhoDoodleCard, WhoFinalCard, WhoHeroCard, WhoHeroTruthCard, WhoMimicCard, WhoPassCard, WhoQuipCard, WhoRemixCard, WhoSyncCard, WhoTruthCard, WhoVoteCard, WhoWarpCard, WhoWhoseCard } from '@party/shared';
import { RoomPhoto } from '../../photos/Picture';
import { Avatar } from './Avatar';
import { Chosen } from './Chosen';
import { PairText } from './Context';
import { Doodle } from './Doodle';
import { FullPortrait } from './PassItOn';
import { JokeText } from './Quip';
import { revealOrder, TURN_SECONDS } from './Truth';
import { StretchedFace } from './Warp';
import { useWhoTexts } from './texts';

interface Props<Card> {
  card: Card;
  names: Record<string, string>;
  playerId: string;
}

export function CardReveal({ card, ...props }: Props<WhoCard>) {
  switch (card.type) {
    case 'vote':
      return <VoteReveal card={card} {...props} />;
    case 'hero':
      return <HeroReveal card={card} {...props} />;
    case 'quip':
    case 'remix':
      return <QuipReveal card={card} {...props} />;
    case 'truthHero':
    case 'truthWorld':
      return <TruthReveal card={card} {...props} />;
    case 'context':
      return <ContextReveal card={card} {...props} />;
    case 'mimic':
      return <MimicReveal card={card} {...props} />;
    case 'doodle':
      return <DoodleReveal card={card} {...props} />;
    case 'passItOn':
      return <PassReveal card={card} {...props} />;
    case 'warp':
      return <WarpReveal card={card} {...props} />;
    case 'twoTruths':
      return <FinalReveal card={card} {...props} />;
    case 'sync':
      return <SyncReveal card={card} {...props} />;
    case 'whose':
      return <WhoseReveal card={card} {...props} />;
  }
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

/** The jokes with their authors. Only the authors have points here. */
function QuipReveal({ card, names, playerId }: Props<WhoQuipCard | WhoRemixCard>) {
  const { quip: text, game } = useWhoTexts();
  const { battle } = card;
  if (!battle?.outcome) return <p className="muted hint">{text.nobodyWrote}</p>;
  const { jokes, counts, own, outcome } = battle;
  const most = Math.max(0, ...(counts ?? []));
  const about = !outcome.voted && (outcome.same.includes(true) ? text.same : text.noRival);
  return (
    <>
      {about && <p className="turn">{about}</p>}
      <ul className="players reveal">
        {jokes.map((joke, i) => {
          const author = outcome.authors[i]!;
          const count = counts?.[i] ?? 0;
          return (
            <li key={i} className={outcome.voted && count > 0 && count === most ? 'leader' : ''}>
              <p className="joke">
                <JokeText joke={joke} atOnce />
              </p>
              <span className="reveal-name later">
                <Avatar id={author} />
                <b>{names[author]}</b>
                {outcome.voted && <span className="badge">{game.votes(count)}</span>}
              </span>
              {outcome.knockout === i && <span className="knockout later pop">🥊 {text.knockout}</span>}
              {outcome.votes && <Chosen answers={outcome.votes} answer={i} names={names} jokers={null} />}
            </li>
          );
        })}
      </ul>
      {own !== null && (
        <div className="later">
          <MyPoints card={card} playerId={playerId} />
        </div>
      )}
    </>
  );
}

/** The headlines with their authors, and what the answers were really about. */
function ContextReveal({ card, names, playerId }: Props<WhoContextCard>) {
  const { context: text, game } = useWhoTexts();
  const { pairs, outcome } = card;
  if (!pairs || !outcome) return <p className="muted hint">{text.nothing}</p>;
  const most = Math.max(...outcome.counts);
  return (
    <>
      {!outcome.voted && <p className="turn">{text.noRival}</p>}
      <ul className="players reveal">
        {pairs.map(({ headline, answer, victimId }, i) => {
          const author = outcome.authors[i]!;
          const count = outcome.counts[i]!;
          return (
            <li key={i} className={count > 0 && count === most ? 'leader' : ''}>
              <PairText headline={headline} answer={answer} name={names[victimId] ?? ''} />
              <span className="muted small later">{text.asked(outcome.questions[i]!)}</span>
              <span className="reveal-name later">
                ✍️ <Avatar id={author} />
                <b>{names[author]}</b>
                {outcome.voted && <span className="badge">{game.votes(count)}</span>}
              </span>
              {outcome.votes && <Chosen answers={outcome.votes} answer={i} names={names} jokers={null} />}
            </li>
          );
        })}
      </ul>
      <div className="later">
        <MyPoints card={card} playerId={playerId} />
      </div>
    </>
  );
}

/** The drawings with their authors, the best ones first. */
function DoodleReveal({ card, names, playerId }: Props<WhoDoodleCard>) {
  const { doodle: text, game } = useWhoTexts();
  const { drawings, outcome } = card;
  if (card.cancelled) return <p className="turn">{game.cancelled}</p>;
  if (!drawings?.length || !outcome) return <p className="muted hint">{text.nothing}</p>;
  const { authors, counts, voted, votes } = outcome;
  const most = Math.max(...counts);
  const shown = drawings.map((id, i) => ({ id, i, author: authors[i]!, count: counts[i]! })).sort((a, b) => b.count - a.count);
  return (
    <>
      {!voted && <p className="turn">{text.noRival}</p>}
      <ul className="photo-list">
        {shown.map(({ id, i, author, count }) => (
          <li key={id} className={(most > 0 && count === most) || !voted ? 'leader' : ''}>
            <Doodle id={id} card={card} label={names[author] ?? ''} />
            <span className="reveal-name">
              <Avatar id={author} />
              <b>{names[author]}</b>
              {voted && <span className="badge">{game.votes(count)}</span>}
            </span>
            {votes && <Chosen answers={votes} answer={i} names={names} jokers={null} />}
          </li>
        ))}
      </ul>
      {voted && <MyPoints card={card} playerId={playerId} />}
    </>
  );
}

/** The portraits, the one with the best drawing of this pass first, and who has drawn it. */
function PassReveal({ card, names, playerId }: Props<WhoPassCard>) {
  const { passItOn: text, game } = useWhoTexts();
  const { portraits, outcome } = card;
  if (!portraits?.length || !outcome) return <p className="muted hint">{text.nothing}</p>;
  const { authors, counts, votes } = outcome;
  const most = Math.max(...counts);
  const shown = portraits.map((portrait, i) => ({ portrait, i, author: authors[i]!, count: counts[i]! })).sort((a, b) => b.count - a.count);
  return (
    <>
      <ul className="photo-list">
        {shown.map(({ portrait, i, author, count }) => {
          const label = text.portrait(names[portrait.ownerId] ?? '');
          return (
            <li key={portrait.ownerId} className={most > 0 && count === most ? 'leader' : ''}>
              <FullPortrait portrait={portrait} label={label} />
              <span className="muted small">{label}</span>
              <span className="reveal-name">
                ✍️ <Avatar id={author} />
                <b>{names[author]}</b>
                <span className="badge">{game.votes(count)}</span>
              </span>
              {votes && <Chosen answers={votes} answer={i} names={names} jokers={null} />}
            </li>
          );
        })}
      </ul>
      <MyPoints card={card} playerId={playerId} />
    </>
  );
}

function MimicReveal({ card, ...props }: Props<WhoMimicCard>) {
  const text = useWhoTexts().mimic;
  const faces = (card.pictures ?? []).map(({ authorId, photo }) => ({
    authorId,
    picture: photo ? <RoomPhoto id={photo} label={props.names[authorId] ?? ''} /> : <p className="photo photo-empty muted">{text.gone}</p>,
  }));
  return <FacesReveal card={card} faces={faces} text={text} {...props} />;
}

function WarpReveal({ card, ...props }: Props<WhoWarpCard>) {
  const faces = (card.faces ?? []).map((face) => ({ authorId: face.authorId, picture: <StretchedFace face={face} label={props.names[face.authorId] ?? ''} /> }));
  return <FacesReveal card={card} faces={faces} text={useWhoTexts().warp} {...props} />;
}

interface FacesProps extends Props<WhoMimicCard | WhoWarpCard> {
  faces: { authorId: string; picture: ReactNode }[];
  text: { noRival: string; nothing: string };
}

/** The best face is big, the others are under it by their votes. */
function FacesReveal({ card, names, playerId, faces, text }: FacesProps) {
  const { game } = useWhoTexts();
  const { outcome } = card;
  if (faces.length === 0 || !outcome) return <p className="muted hint">{text.nothing}</p>;
  const { counts, voted, votes } = outcome;
  const countOf = (id: string) => counts[id] ?? 0;
  const most = Math.max(...faces.map(({ authorId }) => countOf(authorId)));
  const isBest = (id: string) => most > 0 && countOf(id) === most;
  return (
    <>
      {!voted && <p className="turn">{text.noRival}</p>}
      <ul className="photo-list">
        {faces.toSorted((a, b) => countOf(b.authorId) - countOf(a.authorId)).map(({ authorId, picture }) => (
          <li key={authorId} className={isBest(authorId) || !voted ? 'leader' : ''}>
            {picture}
            <span className="reveal-name">
              <Avatar id={authorId} />
              <b>{names[authorId]}</b>
              {voted && <span className="badge">{game.votes(countOf(authorId))}</span>}
            </span>
            {votes && <Chosen answers={votes} answer={authorId} names={names} jokers={null} />}
          </li>
        ))}
      </ul>
      {voted && <MyPoints card={card} playerId={playerId} />}
    </>
  );
}

/** The lies one after another, each with whom it has fooled; the truth is the last. */
function TruthReveal({ card, names, playerId }: Props<WhoTruthCard | WhoHeroTruthCard>) {
  const { truth: text, game, aboutUs } = useWhoTexts();
  const { options, outcome } = card;
  if (card.type === 'truthHero' && card.cancelled) return <p className="turn">{game.cancelled}</p>;
  if (!options || !outcome) return <p className="muted hint">{aboutUs.nothing}</p>;
  const { shown, ignored } = revealOrder(outcome);
  const authorsOf = (i: number) => outcome.authors[i]!.map((id) => names[id] ?? '');
  const source = card.type === 'truthWorld' ? card.outcome?.source : undefined;
  const matched = card.type === 'truthHero' ? (card.outcome?.matched ?? []) : [];
  const after = (turns: number) => ({ animationDelay: `${turns * TURN_SECONDS}s` });
  return (
    <>
      <ul className="players reveal">
        {shown.map((i, turn) => {
          const isTrue = i === outcome.truth;
          return (
            <li key={i} className={isTrue ? 'by-turn leader' : 'by-turn'} style={after(turn)}>
              <span className="reveal-name">
                <b>{options[i]}</b>
                <span className="badge">{game.votes(outcome.counts[i]!)}</span>
              </span>
              <span className="muted">{isTrue ? `✅ ${text.isTrue}` : `🤥 ${authorsOf(i).length > 0 ? text.by(authorsOf(i)) : text.byGame}`}</span>
              {isTrue && matched.length > 0 && <span>🎯 {text.matched(matched.map((id) => names[id] ?? ''))}</span>}
              {outcome.choices && <Chosen answers={outcome.choices} answer={i} names={names} jokers={null} />}
            </li>
          );
        })}
      </ul>
      <div className="by-turn" style={after(shown.length)}>
        {ignored.length > 0 && (
          <p className="muted small ignored">
            {text.ignored}: {ignored.map((i) => `${options[i]} (${authorsOf(i).join(', ') || text.byGame})`).join('; ')}
          </p>
        )}
        <MyPoints card={card} playerId={playerId} />
        {source && (
          <p className="muted hint">
            <a className="source-link" href={source} target="_blank" rel="noreferrer">
              {text.doubt}
            </a>
          </p>
        )}
      </div>
    </>
  );
}

/** What one player has said about themselves: who has chosen what, then the lie. */
function FinalReveal({ card, names, playerId }: Props<WhoFinalCard>) {
  const { final: text, game, truth } = useWhoTexts();
  const { turn, outcome } = card;
  if (!turn || !outcome) return <p className="muted hint">{text.nothing}</p>;
  return (
    <>
      <p className="turn about-hero">
        <Avatar id={turn.authorId} />
        <span>{text.about(names[turn.authorId] ?? '')}</span>
      </p>
      <ul className="players reveal">
        {turn.statements.map((statement, i) => (
          <li key={i} className={i === outcome.lie ? 'hero-answer' : ''}>
            <span className="reveal-name">
              <b>{statement}</b>
              <span className="badge">{game.votes(outcome.counts[i]!)}</span>
            </span>
            <span className="muted later">{i === outcome.lie ? `🤥 ${text.isLie}` : `✅ ${truth.isTrue}`}</span>
            {outcome.choices && <Chosen answers={outcome.choices} answer={i} names={names} jokers={null} />}
          </li>
        ))}
      </ul>
      {/* Not before the lie: the points would give it away. */}
      <div className="later">
        <MyPoints card={card} playerId={playerId} />
      </div>
    </>
  );
}

/** The fact, whom everybody has named, then the author. */
function WhoseReveal({ card, names, playerId }: Props<WhoWhoseCard>) {
  const { whose: text, game } = useWhoTexts();
  const { turn, outcome } = card;
  if (!turn || !outcome) return <p className="muted hint">{text.tooFew}</p>;
  const { authorId, same, counts, choices } = outcome;
  // The author is here even if nobody has named them. The order is the same on every phone.
  const rows = Object.keys(counts).filter((id) => id === authorId || counts[id]! > 0).sort((a, b) => counts[b]! - counts[a]!);
  return (
    <>
      <p className="fact">{turn.fact}</p>
      <ul className="players reveal">
        {rows.map((id) => (
          <li key={id} className={id === authorId ? 'hero-answer' : ''}>
            <span className="reveal-name">
              <Avatar id={id} />
              <b>{names[id]}</b>
              <span className="badge">{game.votes(counts[id]!)}</span>
            </span>
            {id === authorId && <span className="muted later">✍️ {text.isAuthor}</span>}
            {same.includes(id) && <span className="muted later">👯 {text.wroteSame}</span>}
            {choices && <Chosen answers={choices} answer={id} names={names} jokers={null} />}
          </li>
        ))}
      </ul>
      {/* Not before the author: the points would give them away. */}
      <div className="later">
        <MyPoints card={card} playerId={playerId} />
      </div>
    </>
  );
}

/** What each of the two has written. */
function SyncReveal({ card, names, playerId }: Props<WhoSyncCard>) {
  const { sync: text } = useWhoTexts();
  const answers = card.outcome?.answers ?? {};
  // Both, in the order the names have on every phone.
  return (
    <>
      <ul className="players reveal">
        {Object.entries(names).map(([id, name]) => (
          <li key={id}>
            <span className="reveal-name">
              <Avatar id={id} />
              <b>{name}</b>
            </span>
            <span className={answers[id] ? 'fact' : 'muted'}>{answers[id] ?? text.silent}</span>
          </li>
        ))}
      </ul>
      <MyPoints card={card} playerId={playerId} />
    </>
  );
}

/** What the card has brought this player, and what became of their joker. */
function MyPoints({ card, playerId, children }: { card: WhoCard; playerId: string; children?: ReactNode }) {
  const { game: text, sync } = useWhoTexts();
  // Two who play together have no points, only matches.
  if (card.isMatch !== null) {
    return (
      <div className="my-points" role="status">
        <p className="result-personal">{card.isMatch ? `💞 ${sync.isMatch}` : `💨 ${sync.isMiss}`}</p>
      </div>
    );
  }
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
