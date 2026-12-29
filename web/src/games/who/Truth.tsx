import type { WhoBluffOutcome, WhoHeroTruthCard, WhoStep, WhoTruthCard } from '@party/shared';
import { Avatar } from './Avatar';
import { Chosen } from './Chosen';
import { CardStep } from './CardStep';
import { TextAnswer } from './TextAnswer';
import { useWhoTexts } from './texts';

interface Props {
  card: WhoTruthCard | WhoHeroTruthCard;
  names: Record<string, string>;
  now: number;
  step: WhoStep;
  playerId: string;
  connected: boolean;
  line: string | null;
}

/** Before the fact on an evening of lies: one player chooses its topic, the others see from what. */
function TopicStep({ card, topic, step, playerId, line }: Pick<Props, 'card' | 'step' | 'playerId' | 'line'> & { topic: NonNullable<WhoTruthCard['topic']> }) {
  const { truth: text } = useWhoTexts();
  const isMine = topic.chooserId === playerId;
  return (
    <CardStep card={card} step={step} hint={line ?? (isMine ? text.topicHint : '')} counted={false}>
      {(send, busy) => (
        <ul className="choice-list wide">
          {topic.options.map((option, i) => (
            <li key={option}>
              <button type="button" disabled={busy || !isMine} onClick={() => void send(i)}>
                {option}
              </button>
            </li>
          ))}
        </ul>
      )}
    </CardStep>
  );
}

/** Under the fact: first everybody writes a lie, then looks for the truth. */
export function TruthStep({ card, names, step, now, playerId, connected, line }: Props) {
  const { truth: text, game, aboutUs } = useWhoTexts();
  const { entry, options, own, mine } = card;
  const topic = card.type === 'truthWorld' ? card.topic : null;
  if (topic) return <TopicStep card={card} topic={topic} step={step} playerId={playerId} line={line} />;
  const knew = card.type === 'truthWorld' && card.knew;
  const heroId = card.type === 'truthHero' ? card.heroId : null;
  const isHero = heroId === playerId;
  const survey = card.type === 'truthHero' ? card.survey : null;
  const watching = card.type === 'truthHero' ? card.watching : null;
  const canSwap = card.swapUntil !== null && now < card.swapUntil;
  const task = heroId === null ? text.write : isHero ? text.writeTruth : text.writeAbout(names[heroId] ?? '');
  return (
    <CardStep card={card} step={step} hint={line ?? (canSwap ? (survey ? aboutUs.swapOnce : game.swapOnce) : mine !== null ? text.chosen : '')} canSwap={canSwap}>
      {(send, busy) => (
        <>
          {entry && (
            <>
              {card.swapped && <p className="muted hint">{game.swapped}</p>}
              {heroId !== null && (
                <p className={isHero ? 'turn me about-hero' : 'turn about-hero'}>
                  <Avatar id={heroId} />
                  <span>{task}</span>
                </p>
              )}
              {heroId === null && (knew && !entry.ready ? <p className="turn">{text.knew}</p> : <p className="muted hint">{task}</p>)}
              {survey && survey.heroes !== null && <p className="muted hint">{aboutUs.notEverybody(survey.heroes)}</p>}
              <TextAnswer key={card.text} entry={entry} labels={[isHero ? text.myTruth(card.hint) : text.lie(card.hint)]} step={step} busy={busy} connected={connected} onSend={send} />
            </>
          )}
          {!entry && !options && isHero && (
            <p className="turn me about-hero">
              <Avatar id={playerId} />
              <span>{aboutUs.lieAboutYou}</span>
            </p>
          )}
          {options && watching && (
            <>
              <p className="muted hint">{text.watch}</p>
              <ul className="players reveal">
                {options.map((option, i) => (
                  <li key={i} className={i === own ? 'leader' : ''}>
                    <span className="reveal-name">
                      <b>{option}</b>
                      <span className="badge">{game.votes(watching.counts[i]!)}</span>
                    </span>
                    {i === own && <span className="muted">✅ {text.isTrue}</span>}
                    {watching.choices && <Chosen answers={watching.choices} answer={i} names={names} jokers={null} />}
                  </li>
                ))}
              </ul>
            </>
          )}
          {options && !watching && (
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
export function revealOrder({ counts, truth }: Pick<WhoBluffOutcome, 'counts' | 'truth'>): { shown: number[]; ignored: number[] } {
  const lies = counts.map((_, i) => i).filter((i) => i !== truth);
  const believed = lies.filter((i) => counts[i]! > 0).sort((a, b) => counts[a]! - counts[b]!);
  return { shown: [...believed, truth], ignored: lies.filter((i) => counts[i] === 0) };
}

/** Between two options on the reveal: enough to read who has believed what. */
export const TURN_SECONDS = 1.2;

/** From when all of it is on the screen: before that the narrator would give the truth away. */
export const revealSeconds = (outcome: Pick<WhoBluffOutcome, 'counts' | 'truth'>) => revealOrder(outcome).shown.length * TURN_SECONDS;
