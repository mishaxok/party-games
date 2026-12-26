import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { checkPack, PACK_LIMITS, PACK_TYPES, type Pack, type PackType } from '@party/shared';
import { plural } from '../spy/plural';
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
  type Problems,
} from './draft';

const TYPE_TEXT: Record<PackType, { name: string; about: string; add: string; counted: readonly [string, string, string] }> = {
  locations: {
    name: 'Локации',
    about: 'Места, и у каждого — роли для игроков.',
    add: 'Новая локация',
    counted: ['локация', 'локации', 'локаций'],
  },
  words: { name: 'Слова', about: 'Просто слова, без ролей.', add: 'Новое слово', counted: ['слово', 'слова', 'слов'] },
};
const ROLES = ['роль', 'роли', 'ролей'] as const;

const LIST_EXAMPLE = `Пляж: спасатель, турист
Самолёт: пилот, пассажир`;

type Change = (change: (draft: PackDraft) => PackDraft) => void;

interface Props {
  /** A saved pack to change; without it the editor creates a new one. */
  pack?: Pack;
  onSaved: (pack: Pack) => void;
  onClose: () => void;
}

/**
 * A pack field by field: title, type, then words or locations one by one. What is typed is checked
 * with the server's own schema, and every mistake is shown next to its field.
 */
export function PackEditor({ pack, onSaved, onClose }: Props) {
  const [initial] = useState(() => (pack ? draftFromPack(pack) : emptyDraft()));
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
    () => (tried ? new Map([...serverProblems, ...checkDraft(draft)]) : new Map()),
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
    if (changed && !window.confirm('Выйти без сохранения? Изменения пропадут.')) return;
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
      setError('Пока не сохранить: исправь то, что отмечено красным');
      showProblems(ready, found);
      return;
    }
    setBusy(true);
    try {
      onSaved(pack ? await updatePack(pack.id, checked.pack) : await createPack(checked.pack));
    } catch (failure) {
      if (!(failure instanceof PackRequestError)) throw failure;
      setError(failure.message);
      const located = locateIssues(ready, failure.issues);
      setServerProblems(located);
      showProblems(ready, located);
    } finally {
      setBusy(false);
    }
  }

  const { type } = draft;
  const items = allItems(draft);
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
      <h2>{pack ? `Изменить «${pack.title}»` : 'Новый пак'}</h2>

      <label className="field">
        <span>Название пака</span>
        <input
          value={draft.title}
          onChange={(e) => change((d) => ({ ...d, title: e.target.value }))}
          maxLength={PACK_LIMITS.titleMax}
          placeholder="Например, Наш офис"
          autoComplete="off"
          aria-invalid={problems.has('title')}
        />
        <Problem text={problems.get('title')} />
      </label>

      <div className="setting">
        <span>Что в паке</span>
        <div className="segmented two" role="radiogroup" aria-label="Что в паке">
          {PACK_TYPES.map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={type === option}
              aria-invalid={problems.has('type')}
              className={type === option ? 'selected' : ''}
              onClick={() => change((d) => ({ ...d, type: option }))}
            >
              {TYPE_TEXT[option].name}
            </button>
          ))}
        </div>
        {type && <p className="muted small">{TYPE_TEXT[type].about}</p>}
        <Problem text={problems.get('type')} />
        {hiddenRoles && (
          <p className="problem">В паке слов ролей нет: если сохранить так, роли пропадут. Вернёшь «Локации» — вернутся.</p>
        )}
      </div>

      {type && (
        <>
          <div>
            <p aria-live="polite">
              <b>
                {items.length} {plural(items.length, TYPE_TEXT[type].counted)}
              </b>
              {items.length < PACK_LIMITS.itemsMin && (
                <span className={tried ? 'problem' : 'muted'}> — нужно хотя бы {PACK_LIMITS.itemsMin}</span>
              )}
            </p>
            {items.length >= PACK_LIMITS.itemsMin && <Problem text={problems.get('items')} />}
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

          <div>
            <button
              type="button"
              className="quiet"
              onClick={() => change((d) => ({ ...d, groups: [...d.groups, newGroup('')] }))}
            >
              + Категория
            </button>
            <p className="muted small">Категории — по желанию: это подсказка для шпиона, например «Транспорт».</p>
          </div>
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
          Отмена
        </button>
        <button type="submit" className="primary" disabled={busy}>
          Сохранить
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
  const name = group.category?.trim() || 'Без категории';
  const only = draft.groups.length === 1;

  function add(): string {
    if (hasItem(draft, group.pending)) return 'Уже есть в этом паке';
    const item = newItem(group.pending);
    change((d) => updateGroup(d, group.id, (g) => ({ ...g, pending: '', items: [...g.items, item] })));
    if (type === 'locations') onOpen(item.id); // straight to its roles
    return '';
  }

  function remove() {
    const question = `Удалить категорию «${name}» и всё, что в ней?`;
    if (group.items.length === 0 || window.confirm(question)) change((d) => removeGroup(d, group.id));
  }

  return (
    <div className="editor-group" role="group" aria-label={name}>
      {group.category === null ? (
        !only && <span className="muted small">{name}</span>
      ) : (
        <>
          <Row
            label="Название категории"
            value={group.category}
            placeholder="Категория"
            problem={problems.get(`category:${group.id}`)}
            autoFocus={group.category === '' && group.items.length === 0}
            onChange={(category) => change((d) => updateGroup(d, group.id, (g) => ({ ...g, category })))}
            removeLabel={`Удалить категорию «${name}»`}
            onRemove={remove}
          />
        </>
      )}

      {group.items.length > 0 && (
        <ul className="editor-items">
          {group.items.map((item) => (
            <li key={item.id}>
              {type === 'words' ? (
                <Row
                  label="Слово"
                  value={item.text}
                  problem={problems.get(`item:${item.id}`)}
                  onChange={(text) => change((d) => updateItem(d, item.id, (i) => ({ ...i, text })))}
                  removeLabel={`Удалить «${item.text}»`}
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
        label={TYPE_TEXT[type].add}
        value={group.pending}
        onChange={(pending) => change((d) => updateGroup(d, group.id, (g) => ({ ...g, pending })))}
        onAdd={add}
      />
    </div>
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
        <span>{item.text || 'Без названия'}</span>
        <span className="muted small">{count === 0 ? 'нет ролей' : `${count} ${plural(count, ROLES)}`}</span>
      </button>
    );
  }

  function remove() {
    if (count === 0 || window.confirm(`Удалить «${item.text}» вместе с ролями?`)) {
      change((d) => removeItem(d, item.id));
    }
  }

  return (
    <div className="location-open" role="group" aria-label={`Локация «${item.text}»`}>
      <Row
        label="Название локации"
        value={item.text}
        problem={problems.get(`item:${item.id}`)}
        onChange={(text) => update((i) => ({ ...i, text }))}
        removeLabel={`Удалить «${item.text}»`}
        onRemove={remove}
      />
      <span className="muted small">
        Роли: от {PACK_LIMITS.rolesMin} до {PACK_LIMITS.rolesMax}. Если игроков больше, роли повторятся.
      </span>
      {item.roles.map((role) => (
        <Row
          key={role.id}
          label="Роль"
          value={role.text}
          problem={problems.get(`role:${role.id}`)}
          onChange={(text) => update((i) => ({ ...i, roles: i.roles.map((r) => (r.id === role.id ? { ...r, text } : r)) }))}
          removeLabel={`Удалить роль «${role.text}»`}
          onRemove={() => update((i) => ({ ...i, roles: i.roles.filter((r) => r.id !== role.id) }))}
        />
      ))}
      {(count < PACK_LIMITS.rolesMax || item.pendingRole !== '') && (
        <AddField
          label="Новая роль"
          value={item.pendingRole}
          problem={problems.get(`roles:${item.id}`)}
          autoFocus={count === 0}
          onChange={(pendingRole) => update((i) => ({ ...i, pendingRole }))}
          onAdd={() => {
            if (addRoles(item, item.pendingRole).roles.length === count) return 'Такая роль уже есть';
            update((i) => addRoles(i, i.pendingRole));
            return '';
          }}
        />
      )}
      {count >= PACK_LIMITS.rolesMax && <Problem text={problems.get(`roles:${item.id}`)} />}
      <button type="button" className="quiet" aria-expanded onClick={onToggle}>
        Свернуть
      </button>
    </div>
  );
}

interface RowProps {
  label: string;
  value: string;
  placeholder?: string;
  problem?: string;
  autoFocus?: boolean;
  onChange: (text: string) => void;
  removeLabel: string;
  onRemove: () => void;
}

/** A text that can be corrected in place or removed. */
function Row({ label, value, placeholder, problem, autoFocus, onChange, removeLabel, onRemove }: RowProps) {
  return (
    <div>
      <div className="editor-row">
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
        <button type="button" className="icon-btn" aria-label={removeLabel} onClick={onRemove}>
          ✕
        </button>
      </div>
      <Problem text={problem} />
    </div>
  );
}

interface AddFieldProps {
  label: string;
  value: string;
  problem?: string;
  autoFocus?: boolean;
  onChange: (text: string) => void;
  /** Adds what is typed; returns why not, or ''. */
  onAdd: () => string;
}

/** "New word" and its button. Enter adds too, and the cursor stays: the next one can be typed at once. */
function AddField({ label, value, problem, autoFocus, onChange, onAdd }: AddFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  const [refused, setRefused] = useState('');

  function add() {
    if (value.trim() !== '') setRefused(onAdd());
    input.current?.focus();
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
        <input
          ref={input}
          aria-label={label}
          placeholder={label}
          value={value}
          onChange={(e) => {
            setRefused('');
            onChange(e.target.value);
          }}
          onKeyDown={onKeyDown}
          autoComplete="off"
          autoFocus={autoFocus}
          enterKeyHint="enter"
          aria-invalid={problem !== undefined || refused !== ''}
        />
        <button type="button" aria-label={`Добавить: ${label.toLowerCase()}`} onClick={add}>
          Добавить
        </button>
      </div>
      <Problem text={refused || problem} />
    </div>
  );
}

/** For those who have a ready list: many lines at once, in the pack text format. */
function PasteList({ draft, change }: { draft: PackDraft; change: Change }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');

  function add() {
    const result = addList(draft, text);
    if (result.added === 0) {
      setMessage(result.skipped > 0 ? 'Всё это уже есть в паке' : 'В списке ничего нет');
      return;
    }
    change(() => result.draft);
    setText('');
    setOpen(false);
    setMessage(`Добавлено: ${result.added}${result.skipped > 0 ? `, повторов пропущено: ${result.skipped}` : ''}`);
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
        Вставить списком
      </button>
      {open && (
        <>
          <p className="muted small">
            Каждая строка — слово или локация с ролями: «Пляж: спасатель, турист». Категория — строка «## Транспорт».
          </p>
          <textarea
            className="pack-text"
            aria-label="Список"
            rows={6}
            value={text}
            placeholder={LIST_EXAMPLE}
            spellCheck={false}
            onChange={(e) => setText(e.target.value)}
          />
          <button type="button" onClick={add} disabled={text.trim() === ''}>
            Добавить в пак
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

function Problem({ text }: { text?: string }): ReactNode {
  return text ? <span className="problem">{text}</span> : null;
}
