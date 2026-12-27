import { useState, type FormEvent } from 'react';
import { MAX_COMPANY_NAME_LENGTH, type CompanyView } from '@party/shared';
import { useT } from '../i18n';
import type { DeleteCompanyOutcome, PinOutcome } from './outcomes';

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
  const t = useT();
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
      setError(t.errors.pin[result.error]);
      setBusy(false);
    }
  }

  return (
    <section className="card" aria-label={t.company.label}>
      <h2>{t.company.pinTitle}</h2>
      <p className="muted hint-left">{t.company.pinAbout(code)}</p>
      {open ? (
        <form className="company-form" onSubmit={pin}>
          <label className="field">
            <span>{t.company.name}</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={MAX_COMPANY_NAME_LENGTH}
              autoCapitalize="sentences"
              enterKeyHint="done"
              placeholder={t.company.namePlaceholder}
              autoFocus
            />
          </label>
          <div className="row">
            <button type="button" onClick={() => setOpen(false)}>
              {t.cancel}
            </button>
            <button type="submit" className="primary" disabled={busy || name.trim() === ''}>
              {t.company.pin}
            </button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => setOpen(true)}>
          {t.company.pinRoom}
        </button>
      )}
      {error && <p className="error">{error}</p>}
    </section>
  );
}

/** The owner may delete the company with all its statistics, after a confirmation. */
function OwnerPanel({ name, onDelete }: { name: string; onDelete: Props['onDelete'] }) {
  const t = useT();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function remove() {
    setBusy(true);
    setError('');
    const result = await onDelete();
    // On success the room comes back as an ordinary one and this panel is gone.
    if (!result.ok) {
      setError(t.errors.deleteCompany[result.error]);
      setBusy(false);
    }
  }

  return (
    <section className="card" aria-label={t.company.label}>
      <h2>{t.company.mineTitle}</h2>
      <p className="muted hint-left">{t.company.mineAbout}</p>
      {confirming ? (
        <div className="confirm" role="group" aria-label={t.company.confirm}>
          <p>{t.company.deleteQuestion(name)}</p>
          <div className="row">
            <button type="button" onClick={() => setConfirming(false)} disabled={busy}>
              {t.cancel}
            </button>
            <button type="button" className="danger" onClick={() => void remove()} disabled={busy}>
              {t.company.deleteYes}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="quiet-danger" onClick={() => setConfirming(true)}>
          {t.company.delete}
        </button>
      )}
      {error && <p className="error">{error}</p>}
    </section>
  );
}
