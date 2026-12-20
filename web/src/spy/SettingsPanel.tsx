import { useEffect, useState } from 'react';
import { ROUND_MINUTES_OPTIONS, type LocationSetInfo, type RoomSettings } from '@party/shared';
import { listPacks, loadOwnerToken } from '../packs/api';
import { SETTINGS_ERROR_TEXT, type SettingsOutcome } from './errors';

interface Props {
  settings: RoomSettings;
  /** Built-in sets: the same in every room. */
  locationSets: LocationSetInfo[];
  /** Own packs the host has brought into this room. */
  customSets: LocationSetInfo[];
  isHost: boolean;
  onUpdate: (patch: Partial<RoomSettings>) => Promise<SettingsOutcome>;
  /** Copies one of the host's own packs into the room and chooses it. */
  onAddPack: (packId: string, ownerToken: string) => Promise<SettingsOutcome>;
}

/** The host's own location packs, from /api/packs; refreshed when they come back to this tab. */
function useOwnPacks(enabled: boolean): { packs: LocationSetInfo[]; failed: boolean } {
  const [packs, setPacks] = useState<LocationSetInfo[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const load = () => {
      listPacks()
        .then((all) => {
          if (cancelled) return;
          setFailed(false);
          setPacks(
            all
              .filter((pack) => pack.type === 'locations')
              .map((pack) => ({ id: pack.id, name: pack.title, locationCount: pack.items.length })),
          );
        })
        .catch(() => {
          if (!cancelled) setFailed(true);
        });
    };
    load();
    // A pack made in another tab ("Мои паки" opens in one) shows up on return.
    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled]);

  return { packs, failed };
}

export function SettingsPanel({ settings, locationSets, customSets, isHost, onUpdate, onAddPack }: Props) {
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const own = useOwnPacks(isHost);

  // What the room plays with: the server's copies, so the counts match the dealing.
  const inRoom = [...locationSets, ...customSets];
  const chosen = inRoom.filter((set) => settings.locationSetIds.includes(set.id));
  const locationCount = chosen.reduce((sum, set) => sum + set.locationCount, 0);

  // The host's own packs: those already in the room (even if deleted since), then the rest.
  // A chosen one shows the room's copy (what is dealt); an unchosen one shows the pack as it is
  // now, since switching it on takes a fresh copy.
  const ownSets = [
    ...customSets.map((set) =>
      settings.locationSetIds.includes(set.id) ? set : (own.packs.find((p) => p.id === set.id) ?? set),
    ),
    ...own.packs.filter((pack) => !customSets.some((set) => set.id === pack.id)),
  ];

  async function run(action: () => Promise<SettingsOutcome>) {
    setError('');
    const result = await action();
    if (!result.ok) setError(SETTINGS_ERROR_TEXT[result.error]);
  }

  function toggleSet(id: string) {
    const ids = settings.locationSetIds.includes(id)
      ? settings.locationSetIds.filter((x) => x !== id)
      : [...settings.locationSetIds, id];
    void run(() => onUpdate({ locationSetIds: ids }));
  }

  async function toggleOwn(id: string) {
    const token = loadOwnerToken();
    // Switching off, or a pack this browser doesn't own (anymore): an ordinary setting.
    if (settings.locationSetIds.includes(id) || !token || !own.packs.some((p) => p.id === id)) {
      toggleSet(id);
      return;
    }
    // Switching on takes a fresh copy: edits made since the last time get into the game.
    setBusyId(id);
    await run(() => onAddPack(id, token));
    setBusyId(null);
  }

  function setRow(set: LocationSetInfo, onToggle: () => void, disabled = false) {
    const checked = settings.locationSetIds.includes(set.id);
    // The last chosen set can't be switched off: a game needs locations.
    const isLast = checked && settings.locationSetIds.length === 1;
    return (
      <li key={set.id}>
        <label className={isLast ? 'locked' : ''}>
          <input type="checkbox" checked={checked} disabled={isLast || disabled} onChange={onToggle} />
          <span className="toggle-name">{set.name}</span>
          <span className="muted">{set.locationCount}</span>
        </label>
      </li>
    );
  }

  if (!isHost) {
    return (
      <section className="settings">
        <h2>Настройки</h2>
        <p>
          Раунд: <b>{settings.roundMinutes} мин</b>
        </p>
        <p>
          Локации: <b>{chosen.map((set) => set.name).join(', ')}</b>{' '}
          <span className="muted">({locationCount})</span>
        </p>
        <p className="muted hint-left">Настройки выбирает хост 👑</p>
      </section>
    );
  }

  return (
    <section className="settings">
      <h2>Настройки</h2>

      <div className="setting">
        <span>Длина раунда</span>
        <div className="segmented" role="radiogroup" aria-label="Длина раунда">
          {ROUND_MINUTES_OPTIONS.map((minutes) => (
            <button
              key={minutes}
              type="button"
              role="radio"
              aria-checked={settings.roundMinutes === minutes}
              className={settings.roundMinutes === minutes ? 'selected' : ''}
              onClick={() => void run(() => onUpdate({ roundMinutes: minutes }))}
            >
              {minutes} мин
            </button>
          ))}
        </div>
      </div>

      <div className="setting">
        <span>
          Наборы локаций <span className="muted">· всего {locationCount}</span>
        </span>
        <ul className="toggle-list">{locationSets.map((set) => setRow(set, () => toggleSet(set.id)))}</ul>
      </div>

      <div className="setting">
        <span>Мои паки</span>
        {ownSets.length > 0 && (
          <ul className="toggle-list">
            {ownSets.map((set) => setRow(set, () => void toggleOwn(set.id), busyId !== null))}
          </ul>
        )}
        {own.failed && <p className="muted hint-left">Не удалось загрузить твои паки</p>}
        <p className="muted hint-left">
          {ownSets.length === 0 && !own.failed && 'Своих локаций пока нет. '}
          <a className="pack-link" href="/packs" target="_blank" rel="noopener">
            {ownSets.length === 0 ? 'Создай свой пак' : 'Открыть «Мои паки»'}
          </a>
          {ownSets.length === 0 && ' — он появится здесь.'}
        </p>
      </div>

      {error && <p className="error">{error}</p>}
    </section>
  );
}
