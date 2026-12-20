import { useEffect, useRef, useState } from 'react';
import { MAX_MESSAGE_LENGTH, type FeedEntry, type PlayerView, type RoundInfo } from '@party/shared';
import type { GameOutcome } from './errors';

interface Props {
  round: RoundInfo;
  players: PlayerView[];
  playerId: string;
  busy: boolean;
  onQuestion: (targetId: string, text: string) => Promise<GameOutcome>;
  onAnswer: (text: string) => Promise<GameOutcome>;
}

/**
 * Online mode: the feed of questions and answers for everyone, a question box for the asker
 * and an answer box for the player asked. The texts live only in this round.
 */
export function OnlinePanel({ round, players, playerId, busy, onQuestion, onAnswer }: Props) {
  const nameOf = (id: string | null) => players.find((p) => p.id === id)?.name ?? '';
  const isAsker = round.askerId === playerId;
  const waitingForMe = round.waitingForId === playerId;

  return (
    <section className="online" aria-label="Вопросы и ответы">
      <Feed feed={round.feed} waitingForId={round.waitingForId} playerId={playerId} />

      {waitingForMe ? (
        <div className="turn me">
          <MessageBox
            key={`answer-${round.feed.length}`}
            label={`${nameOf(round.askerId)} спрашивает тебя — ответь`}
            submit="Ответить"
            busy={busy}
            onSend={onAnswer}
          />
        </div>
      ) : isAsker && round.waitingForId === null ? (
        <QuestionBox round={round} players={players} playerId={playerId} busy={busy} onQuestion={onQuestion} />
      ) : (
        <p className="turn">
          {round.waitingForId ? (
            <>
              <b>{nameOf(round.askerId)}</b> ждёт ответа от <b>{nameOf(round.waitingForId)}</b>
            </>
          ) : (
            <>
              Сейчас спрашивает: <b>{nameOf(round.askerId)}</b>
            </>
          )}
        </p>
      )}
    </section>
  );
}

/** Every question of the round, oldest first; scrolls itself (not the page) to the newest. */
function Feed({ feed, waitingForId, playerId }: { feed: FeedEntry[]; waitingForId: string | null; playerId: string }) {
  const list = useRef<HTMLOListElement>(null);
  const lastAnswer = feed.at(-1)?.answer;
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [feed.length, lastAnswer]);

  if (feed.length === 0) return <p className="muted hint">Вопросов пока нет — первый вопрос за спрашивающим.</p>;
  const me = (id: string, name: string) => (id === playerId ? `${name} (ты)` : name);
  return (
    <ol className="feed" aria-label="Лента" ref={list}>
      {feed.map((entry, i) => {
        const last = i === feed.length - 1;
        return (
          <li key={i}>
            <p className="feed-question">
              <b>{me(entry.askerId, entry.askerName)}</b> → <b>{me(entry.targetId, entry.targetName)}</b>:{' '}
              {entry.question}
            </p>
            <p className="feed-answer">
              {entry.answer !== null ? (
                <>
                  <b>{me(entry.targetId, entry.targetName)}:</b> {entry.answer}
                </>
              ) : (
                <span className="muted">{last && waitingForId ? 'ждём ответа…' : 'без ответа'}</span>
              )}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

/** The asker picks a player (not themselves, not who just asked them) and writes the question. */
function QuestionBox({
  round,
  players,
  playerId,
  busy,
  onQuestion,
}: {
  round: RoundInfo;
  players: PlayerView[];
  playerId: string;
  busy: boolean;
  onQuestion: Props['onQuestion'];
}) {
  const targets = players.filter((p) => p.id !== playerId && p.id !== round.askedById);
  const [targetId, setTargetId] = useState<string | null>(null);
  const target = targets.find((p) => p.id === targetId);
  const askedBy = players.find((p) => p.id === round.askedById);

  return (
    <div className="turn me">
      <p className="turn-title">{round.turnCount === 0 ? 'Ты спрашиваешь первым! 🎤' : 'Твоя очередь спрашивать! 🎤'}</p>
      <p>Кого спросишь?</p>
      <div className="turn-targets" role="radiogroup" aria-label="Кого спросить">
        {targets.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={p.id === targetId}
            className={p.id === targetId ? 'selected' : ''}
            onClick={() => setTargetId(p.id)}
          >
            {p.name}
          </button>
        ))}
      </div>
      {askedBy && <p className="turn-note">{askedBy.name} только что спрашивал(а) тебя — в ответ нельзя.</p>}
      {target && (
        <MessageBox
          label={`Вопрос для: ${target.name}`}
          submit="Спросить"
          busy={busy}
          onSend={(text) => onQuestion(target.id, text)}
        />
      )}
    </div>
  );
}

/** A text box with a send button; keeps the text if the server says no. */
function MessageBox({
  label,
  submit,
  busy,
  onSend,
}: {
  label: string;
  submit: string;
  busy: boolean;
  onSend: (text: string) => Promise<GameOutcome>;
}) {
  const [text, setText] = useState('');
  return (
    <form
      className="message-box"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) return;
        void onSend(text).then((result) => {
          if (result.ok) setText('');
        });
      }}
    >
      <label className="field">
        <span>{label}</span>
        <textarea
          className="pack-text"
          value={text}
          rows={2}
          maxLength={MAX_MESSAGE_LENGTH}
          autoCapitalize="sentences"
          enterKeyHint="send"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // Enter sends (Shift+Enter is a new line, which the server turns into a space anyway).
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
      </label>
      <div className="row">
        <span className="muted small">
          {text.length}/{MAX_MESSAGE_LENGTH}
        </span>
        <button type="submit" className="primary" disabled={busy || !text.trim()}>
          {submit}
        </button>
      </div>
    </form>
  );
}
