import { useDeferredValue, useMemo, useState, type FormEvent } from 'react';
import {
  packToText,
  parsePackText,
  PACK_TYPES,
  type Pack,
  type PackTextMessage,
  type PackType,
} from '@party/shared';
import { plural } from '../spy/plural';
import { createPack, PackRequestError, updatePack } from './api';
import { previewGroups } from './preview';

const EXAMPLE = `# Мои локации
## Транспорт
Подводная лодка: капитан, кок, акустик
Самолёт: пилот, стюардесса, пассажир
## Отдых
Пляж: спасатель, турист, продавец мороженого`;

const TYPE_TEXT: Record<PackType, string> = { locations: 'Локации', words: 'Слова' };
const ITEMS_TEXT: Record<PackType, readonly [string, string, string]> = {
  locations: ['локация', 'локации', 'локаций'],
  words: ['слово', 'слова', 'слов'],
};

interface Props {
  /** A saved pack to change; without it the editor creates a new one. */
  pack?: Pack;
  onSaved: (pack: Pack) => void;
  onClose: () => void;
}

/**
 * The pack as text on top, and below it what was understood: categories, items, roles,
 * mistakes with their line. Saving goes through the API, which checks everything again.
 */
export function PackEditor({ pack, onSaved, onClose }: Props) {
  const initialText = useMemo(() => (pack ? packToText(pack) : ''), [pack]);
  const [text, setText] = useState(initialText);
  /** null: the type follows the text (any roles → locations). */
  const [chosenType, setChosenType] = useState<PackType | null>(pack ? pack.type : null);
  const [serverProblems, setServerProblems] = useState<PackTextMessage[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Parsing 200 lines is quick, but let typing stay smooth on a slow phone anyway.
  const deferredText = useDeferredValue(text);
  const deferredType = useDeferredValue(chosenType);
  const result = useMemo(
    () => parsePackText(deferredText, { type: deferredType ?? undefined, lang: pack?.lang }),
    [deferredText, deferredType, pack?.lang],
  );
  const groups = previewGroups(result);
  const empty = text.trim() === '';
  const changed = text !== initialText || (chosenType !== null && chosenType !== (pack?.type ?? null));

  function close() {
    if (changed && !window.confirm('Выйти без сохранения? Изменения пропадут.')) return;
    onClose();
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setError('');
    setServerProblems([]);
    // The preview may be one keystroke behind: check exactly what is in the field now.
    const now = parsePackText(text, { type: chosenType ?? undefined, lang: pack?.lang });
    if (!now.pack) {
      setError('Сначала исправь ошибки — они отмечены ниже');
      return;
    }
    setBusy(true);
    try {
      onSaved(pack ? await updatePack(pack.id, now.pack) : await createPack(now.pack));
    } catch (failure) {
      if (!(failure instanceof PackRequestError)) throw failure;
      setError(failure.message);
      // The server checks with the same schema: point its problems at the lines too.
      setServerProblems(
        failure.issues.map((issue) => {
          const [field, index] = issue.path.split('.');
          const line =
            field === 'items' && index !== undefined ? (now.items[Number(index)]?.line ?? null) : null;
          return { line, message: issue.message };
        }),
      );
    } finally {
      setBusy(false);
    }
  }

  const problems = [...result.errors, ...serverProblems];

  return (
    <form className="card editor" onSubmit={save}>
      <h2>{pack ? `Изменить «${pack.title}»` : 'Новый пак'}</h2>
      {!pack && (
        <p className="muted small">
          Первая строка — <b>«# Название»</b>. Дальше по строке на локацию с ролями через двоеточие (
          <b>«Пляж: спасатель, турист»</b>) или просто по слову в строке. Строка <b>«## Категория»</b> — по
          желанию. Можно вставить пак, скопированный кнопкой «Скопировать».
        </p>
      )}

      <label className="field">
        <span>Текст пака</span>
        <textarea
          className="pack-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={10}
          placeholder={EXAMPLE}
          spellCheck={false}
          autoCapitalize="sentences"
        />
      </label>

      <div className="setting">
        <span>Тип {chosenType === null && !empty && <span className="muted">(определён сам)</span>}</span>
        <div className="segmented two" role="radiogroup" aria-label="Тип пака">
          {PACK_TYPES.map((type) => (
            <button
              key={type}
              type="button"
              role="radio"
              aria-checked={result.type === type}
              className={result.type === type ? 'selected' : ''}
              onClick={() => setChosenType(type)}
            >
              {TYPE_TEXT[type]}
            </button>
          ))}
        </div>
        {result.type === 'words' && hasRolesWritten(text) && (
          <p className="muted small">В паке слов роли не нужны: текст после двоеточия не сохранится.</p>
        )}
      </div>

      {!empty && (
        <section className="preview" aria-label="Предпросмотр">
          <h3>{result.title || <span className="muted">Без названия</span>}</h3>
          <p className="muted small">
            {TYPE_TEXT[result.type]} · {result.items.length}{' '}
            {plural(result.items.length, ITEMS_TEXT[result.type])}
          </p>
          {groups.map((group) => (
            <div key={group.category ?? ''} className="preview-group">
              {group.category && <h4>{group.category}</h4>}
              <ul>
                {group.items.map((item) => (
                  <li key={item.line} className={item.hasError ? 'bad' : ''}>
                    <span className="preview-line">{item.line}</span>
                    <span>
                      {item.text}
                      {'roles' in item && item.roles.length > 0 && (
                        <span className="muted"> — {item.roles.join(', ')}</span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      {!empty && problems.length > 0 && (
        <ul className="problems" aria-label="Ошибки">
          {problems.map((p, i) => (
            <li key={i}>
              {p.line !== null && <strong>Строка {p.line}: </strong>}
              {p.message}
            </li>
          ))}
        </ul>
      )}
      {result.notes.length > 0 && (
        <ul className="notes muted small" aria-label="Исправлено само">
          {result.notes.map((n, i) => (
            <li key={i}>
              Строка {n.line}: {n.message}
            </li>
          ))}
        </ul>
      )}
      {error && <p className="error">{error}</p>}

      <div className="row">
        <button type="button" onClick={close} disabled={busy}>
          Отмена
        </button>
        <button type="submit" className="primary" disabled={busy || empty}>
          Сохранить
        </button>
      </div>
    </form>
  );
}

/** Some line (not a title or category) has "item: roles". */
function hasRolesWritten(text: string): boolean {
  return text.split('\n').some((line) => !line.trim().startsWith('#') && line.includes(':'));
}
