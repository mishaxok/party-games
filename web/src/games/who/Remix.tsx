import { useEffect, useRef, useState } from 'react';
import { countWords, MIN_WARMUP_WORDS, type WhoRemixCard, type WhoStep, type WhoWordEntry } from '@party/shared';
import { serverNow } from '../../room/clock';
import { sendDraft } from './actions';
import { CardStep, type Send } from './CardStep';
import { createDrafts, type Drafts } from './drafts';
import { Jokes } from './Quip';
import { TextAnswer } from './TextAnswer';
import { useWhoTexts } from './texts';

interface Props {
  card: WhoRemixCard;
  step: WhoStep;
  connected: boolean;
  line: string | null;
}

/** Under the question: the warm-up, then an answer put together from words, then the votes of each battle. */
export function RemixStep({ card, step, connected, line }: Props) {
  const { quip, remix: text } = useWhoTexts();
  const { entry, words, battle } = card;

  function problem([typed = '']: string[]): string {
    const count = countWords(typed);
    return typed.trim() === '' || count >= MIN_WARMUP_WORDS ? '' : text.fewWords(count);
  }

  return (
    <CardStep card={card} step={step} hint={line ?? (battle && card.mine !== null ? quip.voted : '')}>
      {(send, busy) => (
        <>
          {entry && (
            <>
              <p className="muted hint">{text.warmup}</p>
              <TextAnswer entry={entry} step={step} busy={busy} connected={connected} problem={problem} onSend={send} />
            </>
          )}
          {words && <WordBuilder entry={words} step={step} busy={busy} connected={connected} onSend={send} />}
          {battle && <Jokes mine={card.mine} battle={battle} busy={busy} onVote={(i) => void send(i)} />}
        </>
      )}
    </CardStep>
  );
}

interface BuilderProps {
  /** What the server has: after a reload the answer begins with it, then this phone knows better. */
  entry: WhoWordEntry;
  step: WhoStep;
  busy: boolean;
  connected: boolean;
  onSend: Send;
}

/** Only the numbers of the words leave the phone: nothing can be typed here. */
function WordBuilder({ entry, step, busy, connected, onSend }: BuilderProps) {
  const { remix: text, writing } = useWhoTexts();
  const { dealt, common, most } = entry;
  const [picked, setPicked] = useState(entry.picked);
  /** The place in the answer of the word to move. */
  const [chosen, setChosen] = useState<number | null>(null);
  const drafts = useRef<Drafts<number[]>>(null);
  const { id, endsAt } = step;

  useEffect(() => {
    const current = createDrafts<number[]>({
      send: (numbers) => sendDraft(id, numbers),
      timeLeft: () => (endsAt === null ? null : endsAt - serverNow()),
    });
    drafts.current = current;
    const onHide = () => document.hidden && current.flush();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      current.stop();
    };
  }, [id, endsAt]);

  const wordOf = (n: number) => dealt[n] ?? common[n - dealt.length] ?? '';
  const isFull = picked.length >= most;

  function change(next: number[], place: number | null = null) {
    setPicked(next);
    setChosen(place);
    drafts.current?.changed(next);
  }

  function move(by: -1 | 1) {
    if (chosen === null) return;
    const [here, there] = [picked[chosen]!, picked[chosen + by]!];
    change(picked.with(chosen, there).with(chosen + by, here), chosen + by);
  }

  async function send() {
    if (picked.length === 0 || busy || !connected) return;
    drafts.current?.stop();
    setChosen(null);
    if (!(await onSend(picked))) drafts.current?.changed(picked); // still only a draft
  }

  if (entry.ready) {
    return (
      <div className="message-box">
        <p className="written">{entry.picked.map(wordOf).join(' ')}</p>
        <p className="muted hint">{writing.sent}</p>
        <button
          type="button"
          disabled={busy || !connected}
          onClick={() => {
            setPicked(entry.picked);
            void sendDraft(id, entry.picked);
          }}
        >
          {writing.change}
        </button>
      </div>
    );
  }

  const button = (n: number) => (
    <li key={n}>
      <button type="button" disabled={busy || isFull || (n < dealt.length && picked.includes(n))} onClick={() => change([...picked, n])}>
        {wordOf(n)}
      </button>
    </li>
  );
  return (
    <div className="message-box">
      <p className="muted hint">{text.build}</p>
      <ul className="word-line" aria-label={text.answer}>
        {picked.length === 0 && <li className="muted">{text.empty}</li>}
        {picked.map((n, place) => (
          <li key={place}>
            <button
              type="button"
              className={place === chosen ? 'selected' : ''}
              aria-pressed={place === chosen}
              disabled={busy}
              onClick={() => setChosen(place === chosen ? null : place)}
            >
              {wordOf(n)}
            </button>
          </li>
        ))}
      </ul>
      {/* Always there: the words below must not jump from under the finger. */}
      <div className="word-tools">
        <button type="button" disabled={busy || chosen === null || chosen === 0} onClick={() => move(-1)}>
          ← {text.left}
        </button>
        <button type="button" disabled={busy || chosen === null} onClick={() => chosen !== null && change(picked.toSpliced(chosen, 1))}>
          {text.remove}
        </button>
        <button type="button" disabled={busy || chosen === null || chosen === picked.length - 1} onClick={() => move(1)}>
          {text.right} →
        </button>
      </div>
      <p className="muted hint">{isFull ? text.full(most) : text.tapToMove}</p>
      <button type="button" className="primary" disabled={busy || !connected || picked.length === 0} onClick={() => void send()}>
        {writing.ready}
      </button>
      <ul className="word-list" aria-label={text.dealt}>
        {dealt.map((_, n) => button(n))}
      </ul>
      <p className="muted small">{text.common}</p>
      <ul className="word-list common" aria-label={text.common}>
        {common.map((_, i) => button(dealt.length + i))}
      </ul>
      <p className="muted hint">{text.draftCounts}</p>
    </div>
  );
}
