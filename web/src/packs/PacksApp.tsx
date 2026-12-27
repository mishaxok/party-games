import { useEffect, useState } from 'react';
import { GAMES, PACK_LIMITS, type Pack } from '@party/shared';
import { AddByCode } from './AddByCode';
import { deletePack, listPacks, PackRequestError } from './api';
import { PackEditor } from './PackEditor';
import { useT } from '../i18n';
import { SharePanel } from './SharePanel';
import { usePackTexts } from './texts';
import { packErrorText } from './texts/errorText';

/** /packs: the player's own packs (kept on the server, the key is in this browser). */
export function PacksApp() {
  const t = usePackTexts();
  const common = useT();
  const [packs, setPacks] = useState<Pack[] | null>(null);
  /** What failed; said in words when shown, so it follows the language. */
  const [error, setError] = useState<unknown>(null);
  /** What the editor is open for: a new pack, or one of the list (edited in its place). */
  const [editing, setEditing] = useState<'new' | string | null>(null);
  /** The pack waiting for "yes, delete". */
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  /** The pack whose "share" panel is open. */
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [addingByCode, setAddingByCode] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    listPacks()
      .then(setPacks)
      .catch((failure: unknown) => {
        setPacks([]);
        setError(failure);
      });
  }, []);

  useEffect(() => {
    document.title = t.title;
  }, [t]);

  async function remove(pack: Pack) {
    setBusyId(pack.id);
    setError(null);
    try {
      await deletePack(pack.id);
      setPacks((list) => list?.filter((p) => p.id !== pack.id) ?? null);
    } catch (failure) {
      // Already gone (deleted from another tab): just drop it from the list.
      if (failure instanceof PackRequestError && failure.code === 'NOT_FOUND') {
        setPacks((list) => list?.filter((p) => p.id !== pack.id) ?? null);
      } else {
        setError(failure);
      }
    } finally {
      setBusyId(null);
      setConfirmingId(null);
    }
  }

  const full = (packs?.length ?? 0) >= PACK_LIMITS.packsPerOwner;

  return (
    <main className="app">
      <a className="back-link" href={GAMES[0].path}>
        {t.toGame}
      </a>
      <h1>{t.title}</h1>
      <p className="muted small">{t.about}</p>

      {error !== null && <p className="error">{packErrorText(t, error)}</p>}

      {editing === 'new' ? (
        <PackEditor
          onSaved={(pack) => {
            setPacks((list) => [...(list ?? []), pack]);
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      ) : addingByCode ? (
        <AddByCode
          onAdded={(pack) => {
            setPacks((list) => [...(list ?? []), pack]);
            setAddingByCode(false);
          }}
          onClose={() => setAddingByCode(false)}
        />
      ) : (
        <div className="row">
          <button
            type="button"
            className="primary"
            disabled={packs === null || full || editing !== null}
            onClick={() => setEditing('new')}
          >
            {t.newPack}
          </button>
          <button
            type="button"
            disabled={packs === null || full || editing !== null}
            onClick={() => setAddingByCode(true)}
          >
            {t.addByCode}
          </button>
        </div>
      )}
      {full && (
        <p className="hint muted">{t.limit}</p>
      )}

      {packs === null ? (
        <p className="muted hint">{common.loading}</p>
      ) : packs.length === 0 ? (
        editing === null && !addingByCode && (
          <p className="muted hint">
            {t.empty}
          </p>
        )
      ) : (
        <ul className="pack-list" aria-label={t.title}>
          {packs.map((pack) =>
            editing === pack.id ? (
              <li key={pack.id}>
                <PackEditor
                  pack={pack}
                  onSaved={(saved) => {
                    setPacks((list) => list?.map((p) => (p.id === saved.id ? saved : p)) ?? null);
                    setEditing(null);
                  }}
                  onClose={() => setEditing(null)}
                />
              </li>
            ) : (
              <li key={pack.id} className="card pack-item">
                <div>
                  <h2>{pack.title}</h2>
                  <p className="muted small">
                    {common.settings.modes[pack.type]} · {t.items(pack.type, pack.items.length)}
                    {pack.shareCode && ` · ${t.code(pack.shareCode)}`}
                  </p>
                </div>

                {confirmingId === pack.id ? (
                  <div className="confirm" role="group" aria-label={t.confirm}>
                    <p>{t.deleteQuestion(pack.title)}</p>
                    <div className="row">
                      <button
                        type="button"
                        onClick={() => setConfirmingId(null)}
                        disabled={busyId === pack.id}
                      >
                        {common.cancel}
                      </button>
                      <button
                        type="button"
                        className="danger"
                        onClick={() => void remove(pack)}
                        disabled={busyId === pack.id}
                      >
                        {t.deleteYes}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="row">
                      <button type="button" onClick={() => setEditing(pack.id)} disabled={editing !== null}>
                        {t.edit}
                      </button>
                      <button
                        type="button"
                        aria-expanded={sharingId === pack.id}
                        onClick={() => setSharingId((id) => (id === pack.id ? null : pack.id))}
                      >
                        {t.share}
                      </button>
                    </div>
                    {sharingId === pack.id && (
                      <SharePanel
                        pack={pack}
                        onChange={(shareCode) =>
                          setPacks((list) => list?.map((p) => (p.id === pack.id ? { ...p, shareCode } : p)) ?? null)
                        }
                      />
                    )}
                    <button type="button" className="quiet-danger" onClick={() => setConfirmingId(pack.id)}>
                      {t.delete}
                    </button>
                  </>
                )}
              </li>
            ),
          )}
        </ul>
      )}
    </main>
  );
}
