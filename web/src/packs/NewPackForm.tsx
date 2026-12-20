import { useState, type FormEvent } from 'react';
import { parsePackText, type Pack, type PackTextMessage } from '@party/shared';
import { createPack, PackRequestError } from './api';

const EXAMPLE = `# Мои локации
## Транспорт
Подводная лодка: капитан, кок, акустик
Самолёт: пилот, стюардесса, пассажир
## Отдых
Пляж: спасатель, турист, продавец мороженого`;

interface Props {
  onCreated: (pack: Pack) => void;
  onCancel: () => void;
}

/** Type or paste a pack (also how to import a copied one), check it, save it. */
export function NewPackForm({ onCreated, onCancel }: Props) {
  const [text, setText] = useState('');
  const [problems, setProblems] = useState<PackTextMessage[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setError('');
    const parsed = parsePackText(text);
    setProblems(parsed.errors);
    if (!parsed.pack) return;

    setBusy(true);
    try {
      onCreated(await createPack(parsed.pack));
    } catch (failure) {
      if (!(failure instanceof PackRequestError)) throw failure;
      setError(failure.message);
      // The server checks with the same schema: point its problems at the lines too.
      setProblems(
        failure.issues.map((issue) => {
          const [field, index] = issue.path.split('.');
          const line =
            field === 'items' && index !== undefined ? (parsed.items[Number(index)]?.line ?? null) : null;
          return { line, message: issue.message };
        }),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={save}>
      <h2>Новый пак</h2>
      <p className="muted small">
        Первая строка — <b>«# Название»</b>. Дальше по строке на локацию с ролями через двоеточие
        (<b>«Пляж: спасатель, турист»</b>) или просто по слову в строке. Строка <b>«## Категория»</b> — по
        желанию. Можно вставить пак, скопированный кнопкой «Скопировать».
      </p>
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

      {problems.length > 0 && (
        <ul className="problems" aria-label="Ошибки">
          {problems.map((p, i) => (
            <li key={i}>
              {p.line !== null && <strong>Строка {p.line}: </strong>}
              {p.message}
            </li>
          ))}
        </ul>
      )}
      {error && <p className="error">{error}</p>}

      <div className="row">
        <button type="button" onClick={onCancel} disabled={busy}>
          Отмена
        </button>
        <button type="submit" className="primary" disabled={busy || text.trim() === ''}>
          Сохранить
        </button>
      </div>
    </form>
  );
}
