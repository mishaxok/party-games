import { useState } from 'react';
import type { Pack } from '@party/shared';
import { PackRequestError, sharePack, unsharePack } from './api';

interface Props {
  pack: Pack;
  /** The code was made (or turned off: undefined). */
  onChange: (shareCode: string | undefined) => void;
}

/** The pack's code for friends: made on demand, copied, turned off. */
export function SharePanel({ pack, onChange }: Props) {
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
      setError(failure instanceof PackRequestError ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(code!);
      setCopied(true);
    } catch {
      setError('Не получилось скопировать — просто продиктуй код');
    }
  }

  return (
    <section className="share-panel" aria-label="Поделиться паком">
      {code ? (
        <>
          <p className="share-code">{code}</p>
          <p className="muted small">
            Друг вводит этот код в «Мои паки» → «Добавить по коду» и получает свою копию: твой пак он не изменит.
          </p>
          <button type="button" className="primary" onClick={() => void copy()}>
            {copied ? 'Скопировано' : 'Скопировать код'}
          </button>
          <button
            type="button"
            className="quiet-danger"
            disabled={busy}
            onClick={() => void run(() => unsharePack(pack.id).then(() => undefined))}
          >
            Отключить код
          </button>
        </>
      ) : (
        <>
          <p className="muted small">
            Пак получит код из 4 букв. Скопировать пак сможет любой, кто знает код. Его можно отключить.
          </p>
          <button type="button" className="primary" disabled={busy} onClick={() => void run(() => sharePack(pack.id))}>
            Получить код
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
