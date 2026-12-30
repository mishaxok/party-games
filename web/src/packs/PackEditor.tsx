import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { checkPack, GAP, PACK_LIMITS, PACK_TYPES, parseQuestionLine, questionKind, SPY_PACK_TYPES, type Pack, type PackType } from '@party/shared';
import { flushSync } from 'react-dom';
import { useT } from '../i18n';
import { createPack, PackRequestError, updatePack } from './api';
import {
  addList,
  addRoles,
  allItems,
  checkDraft,
  draftContent,
  draftFromPack,
  draftToInput,
  emptyDraft,
  flushPending,
  hasItem,
  itemHasProblem,
  locateIssues,
  newGroup,
  newItem,
  removeGroup,
  removeItem,
  updateGroup,
  updateItem,
  type DraftGroup,
  type DraftItem,
  type PackDraft,
  type PackProblem,
  type Problems,
} from './draft';
import { usePackTexts } from './texts';
import { packErrorText } from './texts/errorText';

type Change = (change: (draft: PackDraft) => PackDraft) => void;

interface Props {
  /** A saved pack to change; without it the editor creates a new one. */
  pack?: Pack;
  onSaved: (pack: Pack) => void;
  onClose: () => void;
}

/**
 * A pack field by field: title, type, then words, locations or questions one by one. What is typed is checked
 * with the server's own schema, and every mistake is shown next to its field.
 */
export function PackEditor({ pack, onSaved, onClose }: Props) {
  const texts = usePackTexts();
  const t = texts.editor;
  const common = useT();
  const [initial] = useState(() => (pack ? draftFromPack(pack, t.questions.hero) : emptyDraft()));
  const [draft, setDraft] = useState(initial);
  /** Mistakes are shown only after the first try to save: an empty form is not a mistake yet. */
  const [tried, setTried] = useState(false);
  const [serverProblems, setServerProblems] = useState<Problems>(new Map());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  /** The unfolded location. */
  const [openId, setOpenId] = useState<string | null>(null);
  /** Goes up when saving failed: time to bring the first mistake into view. */
  const [failures, setFailures] = useState(0);
  const form = useRef<HTMLFormElement>(null);

  const problems = useMemo<Problems>(
    () => (tried ? new Map<string, PackProblem>([...serverProblems, ...checkDraft(draft)]) : new Map()),
    [tried, serverProblems, draft],
  );

  useEffect(() => {
    if (failures > 0) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [failures]);

  const change: Change = (update) => {
    setDraft(update);
    setServerProblems(new Map());
    setError('');
  };

  function close() {
    const changed = draftContent(draft) !== draftContent(initial);
    if (changed && !window.confirm(t.confirmLeave)) return;
    onClose();
  }

  function showProblems(checked: PackDraft, found: Problems) {
    const broken = allItems(checked).find((item) => itemHasProblem(item, found));
    if (broken) setOpenId(broken.id);
    setFailures((n) => n + 1);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const ready = flushPending(draft);
    setDraft(ready);
    setTried(true);
    setServerProblems(new Map());
    setError('');

    const found = checkDraft(ready);
    const { type } = ready;
    const checked = type && checkPack(draftToInput({ ...ready, type }, pack?.lang));
    if (found.size > 0 || !checked || !checked.ok) {
      setError(t.cannotSave);
      showProblems(ready, found);
      return;
    }
    setBusy(true);
    try {
      onSaved(pack ? await updatePack(pack.id, checked.pack) : await createPack(checked.pack));
    } catch (failure) {
      if (!(failure instanceof PackRequestError)) throw failure;
      setError(packErrorText(texts, failure));
      const located = locateIssues(ready, failure.issues);
      setServerProblems(located);
      showProblems(ready, located);
    } finally {
      setBusy(false);
    }
  }

  const { type } = draft;
  const items = allItems(draft);
  // A saved pack stays in its game: questions don't turn into words, nor words into questions.
  const types = !pack ? PACK_TYPES : pack.type === 'questions' ? [] : SPY_PACK_TYPES;
  const hiddenRoles = type === 'words' && items.some((item) => item.roles.length > 0);

  return (
    <form
      ref={form}
      className="card editor"
      onSubmit={(e) => void save(e)}
      noValidate
      // Enter in a field must not save a half-made pack; the "new…" fields handle it themselves.
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault();
      }}
    >
      <h2>{pack ? t.editing(pack.title) : texts.newPack}</h2>

      <label className="field">
        <span>{t.title}</span>
        <input
          value={draft.title}
          onChange={(e) => change((d) => ({ ...d, title: e.target.value }))}
          maxLength={PACK_LIMITS.titleMax}
          placeholder={t.titlePlaceholder}
          autoComplete="off"
          aria-invalid={problems.has('title')}
        />
        <Problem problem={problems.get('title')} />
      </label>

      <div className="setting">
        {types.length > 0 && (
          <>
            <span>{t.type}</span>
            <div className="segmented" role="radiogroup" aria-label={t.type}>
              {types.map((option) => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={type === option}
                  aria-invalid={problems.has('type')}
                  className={type === option ? 'selected' : ''}
                  onClick={() => change((d) => ({ ...d, type: option }))}
                >
                  {texts.types[option]}
                </button>
              ))}
            </div>
          </>
        )}
        {type && <p className="muted small">{t.typeAbout[type]}</p>}
        {type === 'questions' && <QuestionRules />}
        <Problem problem={problems.get('type')} />
        {hiddenRoles && (
          <p className="problem">{t.hiddenRoles}</p>
        )}
      </div>

      {type && (
        <>
          <div>
            <p aria-live="polite">
              <b>{texts.items(type, items.length)}</b>
              {items.length < PACK_LIMITS.itemsMin && (
                <span className={tried ? 'problem' : 'muted'}> — {t.atLeast}</span>
              )}
            </p>
            {items.length >= PACK_LIMITS.itemsMin && <Problem problem={problems.get('items')} />}
          </div>

          {draft.groups.map((group) => (
            <Group
              key={group.id}
              draft={draft}
              group={group}
              type={type}
              problems={problems}
              openId={openId}
              onOpen={setOpenId}
              change={change}
            />
          ))}

          {type !== 'questions' && (
            <div>
              <button
                type="button"
                className="quiet"
                onClick={() => change((d) => ({ ...d, groups: [...d.groups, newGroup('')] }))}
              >
                {t.addCategory}
              </button>
              <p className="muted small">{t.categoryAbout}</p>
            </div>
          )}
        </>
      )}

      <PasteList draft={draft} change={change} />

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button type="button" onClick={close} disabled={busy}>
          {common.cancel}
        </button>
        <button type="submit" className="primary" disabled={busy}>
          {t.save}
        </button>
      </div>
    </form>
  );
}

interface GroupProps {
  draft: PackDraft;
  group: DraftGroup;
  type: PackType;
  problems: Problems;
  openId: string | null;
  onOpen: (id: string | null) => void;
  change: Change;
}

/** One category: its name, its words or locations, and the field for the next one. */
function Group({ draft, group, type, problems, openId, onOpen, change }: GroupProps) {
  const t = usePackTexts().editor;
  const common = useT();
  const name = group.category?.trim() || t.noCategory;
  const only = draft.groups.length === 1;

  function add(): string {
    if (hasItem(draft, group.pending)) return t.itemRepeats;
    const item = newItem(group.pending);
    change((d) => updateGroup(d, group.id, (g) => ({ ...g, pending: '', items: [...g.items, item] })));
    if (type === 'locations') onOpen(item.id); // straight to its roles
    return '';
  }

  function remove() {
    if (group.items.length === 0 || window.confirm(t.confirmCategory(name))) change((d) => removeGroup(d, group.id));
  }

  return (
    <div className="editor-group" role="group" aria-label={name}>
      {group.category === null ? (
        !only && <span className="muted small">{name}</span>
      ) : (
        <>
          <Row
            label={t.categoryName}
            value={group.category}
            placeholder={common.category}
            problem={problems.get(`category:${group.id}`)}
            autoFocus={group.category === '' && group.items.length === 0}
            onChange={(category) => change((d) => updateGroup(d, group.id, (g) => ({ ...g, category })))}
            removeLabel={t.removeCategory(name)}
            onRemove={remove}
          />
        </>
      )}

      {group.items.length > 0 && (
        <ul className="editor-items">
          {group.items.map((item) => (
            <li key={item.id}>
              {type === 'questions' ? (
                <Row
                  long
                  label={t.questions.one}
                  value={item.text}
                  problem={problems.get(`item:${item.id}`)}
                  note={<KindOf line={item.text} />}
                  onChange={(text) => change((d) => updateItem(d, item.id, (i) => ({ ...i, text })))}
                  removeLabel={t.remove(item.text)}
                  onRemove={() => change((d) => removeItem(d, item.id))}
                />
              ) : type === 'words' ? (
                <Row
                  label={common.word}
                  value={item.text}
                  problem={problems.get(`item:${item.id}`)}
                  onChange={(text) => change((d) => updateItem(d, item.id, (i) => ({ ...i, text })))}
                  removeLabel={t.remove(item.text)}
                  onRemove={() => change((d) => removeItem(d, item.id))}
                />
              ) : (
                <Location
                  item={item}
                  open={openId === item.id}
                  problems={problems}
                  onToggle={() => onOpen(openId === item.id ? null : item.id)}
                  change={change}
                />
              )}
            </li>
          ))}
        </ul>
      )}

      <AddField
        long={type === 'questions'}
        label={t.newItem[type]}
        value={group.pending}
        onChange={(pending) => change((d) => updateGroup(d, group.id, (g) => ({ ...g, pending })))}
        onAdd={add}
      />
    </div>
  );
}

/** The three kinds of questions, each by an example. */
function QuestionRules() {
  const t = usePackTexts().editor.questions;
  return (
    <ul className="question-rules">
      {t.examples.map((line) => (
        <li key={line}>
          <code>{line}</code>
          <KindOf line={line} />
        </li>
      ))}
    </ul>
  );
}

/** What this line will be in the game. */
function KindOf({ line }: { line: string }) {
  const t = usePackTexts().editor.questions;
  const question = parseQuestionLine(line);
  if (question.text === '') return null;
  return <span className="muted small">→ {t.kinds[questionKind(question)]}</span>;
}

interface LongFieldProps {
  label: string;
  value: string;
  placeholder?: string;
  autoFocus?: boolean;
  invalid: boolean;
  onChange: (text: string) => void;
  onKeyDown?: (event: KeyboardEvent) => void;
  field?: RefObject<HTMLTextAreaElement | null>;
}

/** One line of text that may be long: it wraps, and the field is as high as the text. */
function LongField({ label, value, placeholder, autoFocus, invalid, onChange, onKeyDown, field }: LongFieldProps) {
  const own = useRef<HTMLTextAreaElement>(null);
  const ref = field ?? own;
  useLayoutEffect(() => {
    const { current } = ref;
    if (!current) return;
    current.style.height = 'auto';
    current.style.height = `${current.scrollHeight + current.offsetHeight - current.clientHeight}px`;
  }, [ref, value]);

  return (
    <textarea
      ref={ref}
      className="pack-text long-field"
      rows={1}
      aria-label={label}
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\s*\n\s*/g, ' '))}
      onKeyDown={onKeyDown ?? ((e) => e.key === 'Enter' && e.preventDefault())}
      autoComplete="off"
      autoFocus={autoFocus}
      enterKeyHint="enter"
      aria-invalid={invalid}
    />
  );
}

interface LocationProps {
  item: DraftItem;
  open: boolean;
  problems: Problems;
  onToggle: () => void;
  change: Change;
}

/** A location: one line when folded, its name and roles when open. */
function Location({ item, open, problems, onToggle, change }: LocationProps) {
  const t = usePackTexts().editor;
  const update = (next: (item: DraftItem) => DraftItem) => change((d) => updateItem(d, item.id, next));
  const count = item.roles.length;

  if (!open) {
    return (
      <button
        type="button"
        className={itemHasProblem(item, problems) ? 'location-line bad' : 'location-line'}
        aria-expanded={false}
        onClick={onToggle}
      >
        <span>{item.text || t.unnamed}</span>
        <span className="muted small">{count === 0 ? t.noRoles : t.roles(count)}</span>
      </button>
    );
  }

  function remove() {
    if (count === 0 || window.confirm(t.confirmLocation(item.text))) {
      change((d) => removeItem(d, item.id));
    }
  }

  return (
    <div className="location-open" role="group" aria-label={t.openLocation(item.text)}>
      <Row
        label={t.locationName}
        value={item.text}
        problem={problems.get(`item:${item.id}`)}
        onChange={(text) => update((i) => ({ ...i, text }))}
        removeLabel={t.remove(item.text)}
        onRemove={remove}
      />
      <span className="muted small">{t.rolesAbout}</span>
      {item.roles.map((role) => (
        <Row
          key={role.id}
          label={t.role}
          value={role.text}
          problem={problems.get(`role:${role.id}`)}
          onChange={(text) => update((i) => ({ ...i, roles: i.roles.map((r) => (r.id === role.id ? { ...r, text } : r)) }))}
          removeLabel={t.removeRole(role.text)}
          onRemove={() => update((i) => ({ ...i, roles: i.roles.filter((r) => r.id !== role.id) }))}
        />
      ))}
      {(count < PACK_LIMITS.rolesMax || item.pendingRole !== '') && (
        <AddField
          label={t.newRole}
          value={item.pendingRole}
          problem={problems.get(`roles:${item.id}`)}
          autoFocus={count === 0}
          onChange={(pendingRole) => update((i) => ({ ...i, pendingRole }))}
          onAdd={() => {
            if (addRoles(item, item.pendingRole).roles.length === count) return t.roleRepeats;
            update((i) => addRoles(i, i.pendingRole));
            return '';
          }}
        />
      )}
      {count >= PACK_LIMITS.rolesMax && <Problem problem={problems.get(`roles:${item.id}`)} />}
      <button type="button" className="quiet" aria-expanded onClick={onToggle}>
        {t.fold}
      </button>
    </div>
  );
}

interface RowProps {
  /** A question: it needs more than one line. */
  long?: boolean;
  /** Under the field while there is no problem with it. */
  note?: ReactNode;
  label: string;
  value: string;
  placeholder?: string;
  problem?: PackProblem;
  autoFocus?: boolean;
  onChange: (text: string) => void;
  removeLabel: string;
  onRemove: () => void;
}

/** A text that can be corrected in place or removed. */
function Row({ long, note, label, value, placeholder, problem, autoFocus, onChange, removeLabel, onRemove }: RowProps) {
  return (
    <div>
      <div className="editor-row">
        {long ? (
          <LongField label={label} value={value} placeholder={placeholder} autoFocus={autoFocus} invalid={problem !== undefined} onChange={onChange} />
        ) : (
          <input
            aria-label={label}
            value={value}
            placeholder={placeholder}
            onChange={(e) => onChange(e.target.value)}
            maxLength={PACK_LIMITS.itemMax}
            autoComplete="off"
            autoFocus={autoFocus}
            aria-invalid={problem !== undefined}
          />
        )}
        <button type="button" className="icon-btn" aria-label={removeLabel} onClick={onRemove}>
          ✕
        </button>
      </div>
      {problem ? <Problem problem={problem} /> : note}
    </div>
  );
}

interface AddFieldProps {
  /** A question: it needs more than one line. */
  long?: boolean;
  label: string;
  value: string;
  problem?: PackProblem;
  autoFocus?: boolean;
  onChange: (text: string) => void;
  /** Adds what is typed; returns why not, or ''. */
  onAdd: () => string;
}

/** "New word" and its button. Enter adds too, and the cursor stays: the next one can be typed at once. */
function AddField({ long, label, value, problem, autoFocus, onChange, onAdd }: AddFieldProps) {
  const t = usePackTexts().editor;
  const input = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const [refused, setRefused] = useState('');

  function add() {
    if (value.trim() !== '') setRefused(onAdd());
    (long ? area : input).current?.focus();
  }

  function type(text: string) {
    setRefused('');
    onChange(text);
  }

  /** Puts it where the cursor is: these signs are hard to find on a phone's keyboard. */
  function insert(sign: string) {
    const { current } = area;
    if (!current) return;
    const [before, after] = [value.slice(0, current.selectionStart), value.slice(current.selectionEnd)];
    const start = before === '' || before.endsWith(' ') ? before + sign : `${before} ${sign}`;
    flushSync(() => type(`${start} ${after.trimStart()}`));
    current.focus();
    current.setSelectionRange(start.length + 1, start.length + 1);
  }

  function onKeyDown(e: KeyboardEvent) {
    // Not while an on-screen or Asian keyboard is still composing the word.
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      add();
    }
  }

  return (
    <div>
      <div className="editor-row">
        {long ? (
          <LongField
            field={area}
            label={label}
            placeholder={label}
            value={value}
            onChange={type}
            onKeyDown={onKeyDown}
            autoFocus={autoFocus}
            invalid={problem !== undefined || refused !== ''}
          />
        ) : (
          <input
            ref={input}
            aria-label={label}
            placeholder={label}
            value={value}
            onChange={(e) => type(e.target.value)}
            onKeyDown={onKeyDown}
            autoComplete="off"
            autoFocus={autoFocus}
            enterKeyHint="enter"
            aria-invalid={problem !== undefined || refused !== ''}
          />
        )}
        <button type="button" aria-label={t.addWhat(label)} onClick={add}>
          {t.add}
        </button>
      </div>
      {refused ? <span className="problem">{refused}</span> : <Problem problem={problem} />}
      {long && (
        <>
          <KindOf line={value} />
          <div className="insert-signs" role="group" aria-label={t.questions.insert}>
            {[GAP, '|', t.questions.hero].map((sign) => (
              <button key={sign} type="button" aria-label={t.questions.insertSign(sign)} onClick={() => insert(sign)}>
                {sign}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** For those who have a ready list: many lines at once, in the pack text format. */
function PasteList({ draft, change }: { draft: PackDraft; change: Change }) {
  const texts = usePackTexts();
  const t = texts.list;
  const isQuestions = draft.type === 'questions';
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');

  function add() {
    const result = addList(draft, text, texts.editor.questions.hero);
    if (result.added === 0) {
      setMessage(result.skipped > 0 ? t.allRepeat : t.nothing);
      return;
    }
    change(() => result.draft);
    setText('');
    setOpen(false);
    setMessage(t.added(result.added, result.skipped));
  }

  return (
    <div className="setting">
      <button
        type="button"
        className="quiet"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          setMessage('');
        }}
      >
        {t.open}
      </button>
      {open && (
        <>
          <p className="muted small">{isQuestions ? t.aboutQuestions : t.about}</p>
          <textarea
            className="pack-text"
            aria-label={t.label}
            rows={6}
            value={text}
            placeholder={isQuestions ? texts.editor.questions.examples.join('\n') : t.example}
            spellCheck={false}
            onChange={(e) => setText(e.target.value)}
          />
          <button type="button" onClick={add} disabled={text.trim() === ''}>
            {t.add}
          </button>
        </>
      )}
      {message && (
        <p className="muted small" role="status">
          {message}
        </p>
      )}
    </div>
  );
}

function Problem({ problem }: { problem?: PackProblem }): ReactNode {
  const { problems } = usePackTexts();
  return problem ? <span className="problem">{problems[problem]}</span> : null;
}
