import { useState, type FormEvent } from 'react';
import { MAX_COMPANY_NAME_LENGTH, type CompanyView } from '@party/shared';
import { DELETE_COMPANY_ERROR_TEXT, PIN_ERROR_TEXT, type DeleteCompanyOutcome, type PinOutcome } from './errors';

interface Props {
  code: string;
  company: CompanyView | null;
  isHost: boolean;
  onPin: (name: string) => Promise<PinOutcome>;
  onDelete: () => Promise<DeleteCompanyOutcome>;
}

/**
 * The room's company, for those who can do something about it: the host of an ordinary room
 * pins it, the owner of a company may delete it. Others see just the name (in the lobby).
 */
export function CompanyPanel({ code, company, isHost, onPin, onDelete }: Props) {
  if (company?.isOwner) return <OwnerPanel name={company.name} onDelete={onDelete} />;
  if (isHost && !company) return <PinPanel code={code} onPin={onPin} />;
  return null;
}

/** The host pins the room for their company: the code stays theirs, friends come back by it any day. */
function PinPanel({ code, onPin }: Pick<Props, 'code' | 'onPin'>) {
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

/** The owner may delete the company with all its statistics, after a confirmation. */
function OwnerPanel({ name, onDelete }: { name: string; onDelete: Props['onDelete'] }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function remove() {
    setBusy(true);
    setError('');
    const result = await onDelete();
    // On success the room comes back as an ordinary one and this panel is gone.
    if (!result.ok) {
      setError(DELETE_COMPANY_ERROR_TEXT[result.error]);
      setBusy(false);
    }
  }

  return (
    <section className="card" aria-label="Компания">
      <h2>Твоя компания 🏠</h2>
      <p className="muted hint-left">
        Ты владелец этой компании: код останется за вами, пока ты её не удалишь.
      </p>
      {confirming ? (
        <div className="confirm" role="group" aria-label="Подтверждение удаления">
          <p>
            Удалить «{name}» вместе со всей статистикой? Вернуть её не получится. Доиграть сейчас можно, а
            потом код перестанет работать.
          </p>
          <div className="row">
            <button type="button" onClick={() => setConfirming(false)} disabled={busy}>
              Отмена
            </button>
            <button type="button" className="danger" onClick={() => void remove()} disabled={busy}>
              Да, удалить
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="quiet-danger" onClick={() => setConfirming(true)}>
          Удалить компанию
        </button>
      )}
      {error && <p className="error">{error}</p>}
    </section>
  );
}
