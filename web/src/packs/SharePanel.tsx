import { useState } from 'react';
import type { Pack } from '@party/shared';
import { sharePack, unsharePack } from './api';
import { usePackTexts } from './texts';
import { packErrorText } from './texts/errorText';

interface Props {
  pack: Pack;
  /** The code was made (or turned off: undefined). */
  onChange: (shareCode: string | undefined) => void;
}

/** The pack's code for friends: made on demand, copied, turned off. */
export function SharePanel({ pack, onChange }: Props) {
  const texts = usePackTexts();
  const t = texts.sharing;
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const code = pack.shareCode;

  async function run(action: () => Promise<string | undefined>) {
    setBusy(true);
    setError('');
    setCopied(false);
    try {
      onChange(await action());
    } catch (failure) {
      setError(packErrorText(texts, failure));
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(code!);
      setCopied(true);
    } catch {
      setError(t.copyFailed);
    }
  }

  return (
    <section className="share-panel" aria-label={t.label}>
      {code ? (
        <>
          <p className="share-code">{code}</p>
          <p className="muted small">{t.how}</p>
          <button type="button" className="primary" onClick={() => void copy()}>
            {copied ? t.copied : t.copy}
          </button>
          <button
            type="button"
            className="quiet-danger"
            disabled={busy}
            onClick={() => void run(() => unsharePack(pack.id).then(() => undefined))}
          >
            {t.turnOff}
          </button>
        </>
      ) : (
        <>
          <p className="muted small">{t.about}</p>
          <button type="button" className="primary" disabled={busy} onClick={() => void run(() => sharePack(pack.id))}>
            {t.get}
          </button>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
