import { useState, type FormEvent } from 'react';
import { PACK_CODE_LENGTH, type Pack, type SharedPackInfo } from '@party/shared';
import { copySharedPack, findSharedPack, PackRequestError } from './api';
import { useT } from '../i18n';
import { usePackTexts } from './texts';
import { packErrorText } from './texts/errorText';

interface Props {
  onAdded: (pack: Pack) => void;
  onClose: () => void;
}

/** A friend's code → what pack it is → a copy of one's own. */
export function AddByCode({ onAdded, onClose }: Props) {
  const t = usePackTexts();
  const common = useT();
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
      setError(failure.code === 'NOT_FOUND' ? t.byCode.notFound : packErrorText(t, failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={(e) => void submit(e)}>
      <h2>{t.addByCode}</h2>
      <label className="field">
        <span>{t.byCode.code}</span>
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
          <p className="muted small">
            {common.settings.modes[found.type]} · {t.items(found.type, found.itemCount)}. {t.byCode.yourCopy}
          </p>
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button type="button" onClick={onClose} disabled={busy}>
          {common.cancel}
        </button>
        <button type="submit" className="primary" disabled={busy || code.trim().length !== PACK_CODE_LENGTH}>
          {found ? t.byCode.add : t.byCode.find}
        </button>
      </div>
    </form>
  );
}
