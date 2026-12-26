import { useEffect, useState } from 'react';
import { PACK_LIMITS, type Pack } from '@party/shared';
import { AddByCode } from './AddByCode';
import { deletePack, listPacks, PackRequestError } from './api';
import { PackEditor } from './PackEditor';
import { packSize } from './packSize';
import { SharePanel } from './SharePanel';

/** /packs: the player's own packs (kept on the server, the key is in this browser). */
export function PacksApp() {
  const [packs, setPacks] = useState<Pack[] | null>(null);
  const [error, setError] = useState('');
  /** What the editor is open for: a new pack, or one of the list (edited in its place). */
  const [editing, setEditing] = useState<'new' | string | null>(null);
  /** The pack waiting for "yes, delete". */
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  /** The pack whose "share" panel is open. */
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [addingByCode, setAddingByCode] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'Мои паки';
    listPacks()
      .then(setPacks)
      .catch((failure: unknown) => {
        setPacks([]);
        setError(failure instanceof PackRequestError ? failure.message : String(failure));
      });
  }, []);

  async function remove(pack: Pack) {
    setBusyId(pack.id);
    setError('');
    try {
      await deletePack(pack.id);
      setPacks((list) => list?.filter((p) => p.id !== pack.id) ?? null);
    } catch (failure) {
      // Already gone (deleted from another tab): just drop it from the list.
      if (failure instanceof PackRequestError && failure.code === 'NOT_FOUND') {
        setPacks((list) => list?.filter((p) => p.id !== pack.id) ?? null);
      } else {
        setError(failure instanceof PackRequestError ? failure.message : String(failure));
      }
    } finally {
      setBusyId(null);
      setConfirmingId(null);
    }
  }

  const full = (packs?.length ?? 0) >= PACK_LIMITS.packsPerOwner;

  return (
    <main className="app">
      <a className="back-link" href="/spy">
        ← К игре
      </a>
      <h1>Мои паки</h1>
      <p className="muted small">
        Свои наборы локаций и слов для игр. Они привязаны к этому браузеру: если очистить данные сайта, доступ
        к ним пропадёт. Важному паку сделай код кнопкой «Поделиться» и запиши его: по нему пак можно добавить снова.
      </p>

      {error && <p className="error">{error}</p>}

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
            Новый пак
          </button>
          <button
            type="button"
            disabled={packs === null || full || editing !== null}
            onClick={() => setAddingByCode(true)}
          >
            Добавить по коду
          </button>
        </div>
      )}
      {full && (
        <p className="hint muted">
          Это максимум — {PACK_LIMITS.packsPerOwner} паков. Удали ненужный, чтобы добавить новый.
        </p>
      )}

      {packs === null ? (
        <p className="muted hint">Загружаем…</p>
      ) : packs.length === 0 ? (
        editing === null && !addingByCode && (
          <p className="muted hint">
            Паков пока нет. Создай первый — или добавь пак друга по коду.
          </p>
        )
      ) : (
        <ul className="pack-list" aria-label="Мои паки">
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
                    {packSize(pack.type, pack.items.length)}
                    {pack.shareCode && ` · код ${pack.shareCode}`}
                  </p>
                </div>

                {confirmingId === pack.id ? (
                  <div className="confirm" role="group" aria-label="Подтверждение удаления">
                    <p>Удалить «{pack.title}»? Вернуть его не получится.</p>
                    <div className="row">
                      <button
                        type="button"
                        onClick={() => setConfirmingId(null)}
                        disabled={busyId === pack.id}
                      >
                        Отмена
                      </button>
                      <button
                        type="button"
                        className="danger"
                        onClick={() => void remove(pack)}
                        disabled={busyId === pack.id}
                      >
                        Да, удалить
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="row">
                      <button type="button" onClick={() => setEditing(pack.id)} disabled={editing !== null}>
                        Изменить
                      </button>
                      <button
                        type="button"
                        aria-expanded={sharingId === pack.id}
                        onClick={() => setSharingId((id) => (id === pack.id ? null : pack.id))}
                      >
                        Поделиться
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
                      Удалить пак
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
