import { useState } from 'react';
import { ROUND_MINUTES_OPTIONS, type LocationSetInfo, type RoomSettings } from '@party/shared';
import { SETTINGS_ERROR_TEXT, type SettingsOutcome } from './errors';

interface Props {
  settings: RoomSettings;
  locationSets: LocationSetInfo[];
  isHost: boolean;
  onUpdate: (patch: Partial<RoomSettings>) => Promise<SettingsOutcome>;
}

export function SettingsPanel({ settings, locationSets, isHost, onUpdate }: Props) {
  const [error, setError] = useState('');

  const chosen = locationSets.filter((set) => settings.locationSetIds.includes(set.id));
  const locationCount = chosen.reduce((sum, set) => sum + set.locationCount, 0);

  async function update(patch: Partial<RoomSettings>) {
    setError('');
    const result = await onUpdate(patch);
    if (!result.ok) setError(SETTINGS_ERROR_TEXT[result.error]);
  }

  function toggleSet(id: string) {
    const ids = settings.locationSetIds.includes(id)
      ? settings.locationSetIds.filter((x) => x !== id)
      : [...settings.locationSetIds, id];
    void update({ locationSetIds: ids });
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
              onClick={() => void update({ roundMinutes: minutes })}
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
        <ul className="toggle-list">
          {locationSets.map((set) => {
            const checked = settings.locationSetIds.includes(set.id);
            // The last chosen set can't be switched off: a game needs locations.
            const isLast = checked && settings.locationSetIds.length === 1;
            return (
              <li key={set.id}>
                <label className={isLast ? 'locked' : ''}>
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={isLast}
                    onChange={() => toggleSet(set.id)}
                  />
                  <span className="toggle-name">{set.name}</span>
                  <span className="muted">{set.locationCount}</span>
                </label>
              </li>
            );
          })}
        </ul>
      </div>

      {error && <p className="error">{error}</p>}
    </section>
  );
}
