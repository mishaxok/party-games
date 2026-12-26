import { useState, type FormEvent } from 'react';
import { PACK_CODE_LENGTH, type Pack, type SharedPackInfo } from '@party/shared';
import { copySharedPack, findSharedPack, PackRequestError } from './api';
import { packSize } from './packSize';

interface Props {
  onAdded: (pack: Pack) => void;
  onClose: () => void;
}

/** A friend's code → what pack it is → a copy of one's own. */
export function AddByCode({ onAdded, onClose }: Props) {
  const [code, setCode] = useState('');
  const [found, setFound] = useState<SharedPackInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (found) onAdded(await copySharedPack(code));
      else setFound(await findSharedPack(code));
    } catch (failure) {
      if (!(failure instanceof PackRequestError)) throw failure;
      setFound(null);
      setError(failure.code === 'NOT_FOUND' ? 'Пака с таким кодом нет: проверь буквы' : failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={(e) => void submit(e)}>
      <h2>Добавить по коду</h2>
      <label className="field">
        <span>Код пака</span>
        <input
          className="code-input"
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            setFound(null);
            setError('');
          }}
          maxLength={PACK_CODE_LENGTH + 2}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="go"
          placeholder="ABCD"
          autoFocus
        />
      </label>
      {found && (
        <div role="status">
          <b className="pack-found">{found.title}</b>
          <p className="muted small">{packSize(found.type, found.itemCount)}. У тебя будет своя копия, её можно менять.</p>
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button type="button" onClick={onClose} disabled={busy}>
          Отмена
        </button>
        <button type="submit" className="primary" disabled={busy || code.trim().length !== PACK_CODE_LENGTH}>
          {found ? 'Добавить себе' : 'Найти'}
        </button>
      </div>
    </form>
  );
}
