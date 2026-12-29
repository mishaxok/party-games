import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { WhoStep, WhoTextEntry } from '@party/shared';
import { serverNow } from '../../room/clock';
import { sendDraft } from './actions';
import { createDrafts, type Drafts } from './drafts';
import { useWhoTexts } from './texts';

interface Props {
  /** What the server has: after a reload the texts begin with it, then this phone knows better. */
  entry: WhoTextEntry;
  step: WhoStep;
  busy: boolean;
  /** Without a connection one can go on writing: the text leaves when it is back. */
  connected: boolean;
  /** Above each field; without them "your answer". */
  labels?: string[];
  /** What is wrong with the texts; '': nothing. They can't be sent then. */
  problem?: (texts: string[]) => string;
  /** false: the server hasn't taken it. */
  onSend: (texts: string[]) => Promise<boolean>;
}

/** Where players write their own answers. Give it a new key with every new question: it begins anew. */
export function TextAnswer({ entry, step, busy, connected, labels, problem, onSend }: Props) {
  const { writing: text } = useWhoTexts();
  const [texts, setTexts] = useState(entry.texts);
  const [withNote] = useState(() => !isNoteRead());
  const drafts = useRef<Drafts>(null);
  const { id, endsAt } = step;
  // Another question may be on its way: what is typed now must not become the answer to it.
  const isBusy = useRef(busy);
  isBusy.current = busy;

  useEffect(() => {
    const current = createDrafts({
      send: async (typed) => !isBusy.current && (await sendDraft(id, typed)),
      timeLeft: () => (endsAt === null ? null : endsAt - serverNow()),
    });
    drafts.current = current;
    // A locked phone or another app: the page may never come back. (On a reload nothing gets out any more.)
    const onHide = () => document.hidden && current.flush();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      current.stop();
    };
  }, [id, endsAt]);

  const isFull = texts.every((typed) => typed.trim() !== '');
  const wrong = problem?.(texts) ?? '';
  const labelOf = (i: number) => labels?.[i] ?? (texts.length === 1 ? text.answer : text.answerNumber(i + 1));

  function change(i: number, typed: string) {
    const next = texts.with(i, typed);
    setTexts(next);
    drafts.current?.changed(next);
  }

  async function send() {
    if (!isFull || wrong || busy || !connected) return;
    drafts.current?.stop();
    if (await onSend(texts)) rememberNote();
    else drafts.current?.changed(texts); // still only a draft
  }

  /** Enter goes to the first empty field, and sends when there is none. */
  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    e.preventDefault();
    const empty = texts.findIndex((typed) => typed.trim() === '');
    if (empty === -1) e.currentTarget.form?.requestSubmit();
    else e.currentTarget.form?.querySelectorAll('textarea')[empty]?.focus();
  }

  if (entry.ready) {
    return (
      <div className="message-box">
        {entry.texts.map((sent, i) => (
          <p key={i} className="written">
            {sent}
          </p>
        ))}
        <p className="muted hint">{text.sent}</p>
        <button
          type="button"
          disabled={busy || !connected}
          onClick={() => {
            setTexts(entry.texts);
            void sendDraft(id, entry.texts);
          }}
        >
          {text.change}
        </button>
      </div>
    );
  }
  return (
    <form
      className="message-box"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      {texts.map((typed, i) => (
        <label key={i} className="field">
          <span>{labelOf(i)}</span>
          <textarea
            className="pack-text"
            value={typed}
            rows={2}
            maxLength={entry.maxLength}
            autoCapitalize="sentences"
            autoComplete="off"
            enterKeyHint={texts.length === 1 ? 'send' : 'next'}
            onChange={(e) => change(i, e.target.value)}
            onKeyDown={onKeyDown}
          />
          <span className="muted small">
            {typed.length}/{entry.maxLength}
          </span>
        </label>
      ))}
      {wrong && <p className="error">{wrong}</p>}
      <button type="submit" className="primary" disabled={busy || !connected || !isFull || wrong !== ''}>
        {text.ready}
      </button>
      <p className="muted hint">{text.draftCounts}</p>
      {withNote && <p className="muted hint">🔒 {text.privacy}</p>}
    </form>
  );
}

/** Who will see the texts is said until the first one is sent from this phone. */
const NOTE_KEY = 'who:textsNote';

// localStorage can throw (private mode, storage full): then it is said again.
function isNoteRead(): boolean {
  try {
    return localStorage.getItem(NOTE_KEY) !== null;
  } catch {
    return false;
  }
}

function rememberNote(): void {
  try {
    localStorage.setItem(NOTE_KEY, '1');
  } catch {
    // ignore
  }
}
