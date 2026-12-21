import { useState, type FormEvent } from 'react';
import { MAX_COMPANY_NAME_LENGTH } from '@party/shared';
import { PIN_ERROR_TEXT, type PinOutcome } from './errors';

interface Props {
  code: string;
  onPin: (name: string) => Promise<PinOutcome>;
}

/**
 * The host pins the room for their company: the code stays theirs, friends come back by it any
 * day. Shown to the host of a room that isn't pinned yet; after that the lobby shows the name.
 */
export function CompanyPanel({ code, onPin }: Props) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function pin(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const result = await onPin(name);
    // On success the room comes back with its company ('room:state') and this panel is gone.
    if (!result.ok) {
      setError(PIN_ERROR_TEXT[result.error]);
      setBusy(false);
    }
  }

  return (
    <section className="card" aria-label="Компания">
      <h2>Играете часто? 🏠</h2>
      <p className="muted hint-left">
        Закрепи комнату: код <b>{code}</b> останется за вашей компанией, заходите по нему в любой день.
      </p>
      {open ? (
        <form className="company-form" onSubmit={pin}>
          <label className="field">
            <span>Название компании</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={MAX_COMPANY_NAME_LENGTH}
              autoCapitalize="sentences"
              enterKeyHint="done"
              placeholder="Например, Пятничные"
              autoFocus
            />
          </label>
          <div className="row">
            <button type="button" onClick={() => setOpen(false)}>
              Отмена
            </button>
            <button type="submit" className="primary" disabled={busy || name.trim() === ''}>
              Закрепить
            </button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => setOpen(true)}>
          Закрепить комнату
        </button>
      )}
      {error && <p className="error">{error}</p>}
    </section>
  );
}
