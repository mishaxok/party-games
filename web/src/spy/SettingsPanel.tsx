import { useEffect, useState } from 'react';
import {
  ROUND_MINUTES_OPTIONS,
  SPY_DIFFICULTIES,
  type LocationSetInfo,
  type PackType,
  type RoomSettings,
  type SpyMode,
  type WordSetInfo,
} from '@party/shared';
import { loadOwnerToken } from '../owner';
import { listPacks } from '../packs/api';
import { SETTINGS_ERROR_TEXT, type SettingsOutcome } from './errors';
import { DIFFICULTY_NAME, spyHintText } from './rules';

interface Props {
  settings: RoomSettings;
  /** Built-in sets: the same in every room. */
  locationSets: LocationSetInfo[];
  wordSets: WordSetInfo[];
  /** Own packs the host has brought into this room. */
  customSets: LocationSetInfo[];
  customWordSets: WordSetInfo[];
  isHost: boolean;
  onUpdate: (patch: Partial<RoomSettings>) => Promise<SettingsOutcome>;
  /** Copies one of the host's own packs into the room and chooses it. */
  onAddPack: (packId: string, ownerToken: string) => Promise<SettingsOutcome>;
}

/** A set of either kind, as this screen shows it. */
interface SetRow {
  id: string;
  name: string;
  size: number;
}

const MODE_TEXT: Record<SpyMode, { name: string; sets: string; ownEmpty: string }> = {
  locations: { name: 'Локации', sets: 'Наборы локаций', ownEmpty: 'Своих локаций пока нет.' },
  words: { name: 'Слова', sets: 'Паки слов', ownEmpty: 'Своих паков слов пока нет.' },
};

/** "Вживую" or "Онлайн": what it means for the players. */
const PLAY_HINT = {
  false: 'Вопросы задаёте вслух, а ход передаёте нажатием.',
  true: 'Вопросы и ответы пишете в игре: можно играть по видеосвязи.',
} as const;

const fromLocations = (sets: LocationSetInfo[]): SetRow[] =>
  sets.map((s) => ({ id: s.id, name: s.name, size: s.locationCount }));
const fromWords = (sets: WordSetInfo[]): SetRow[] => sets.map((s) => ({ id: s.id, name: s.name, size: s.wordCount }));

/** The host's own packs, from /api/packs; refreshed when they come back to this tab. */
function useOwnPacks(enabled: boolean): { packs: (SetRow & { type: PackType })[]; failed: boolean } {
  const [packs, setPacks] = useState<(SetRow & { type: PackType })[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const load = () => {
      listPacks()
        .then((all) => {
          if (cancelled) return;
          setFailed(false);
          setPacks(all.map((pack) => ({ id: pack.id, name: pack.title, size: pack.items.length, type: pack.type })));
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

export function SettingsPanel(props: Props) {
  const { settings, isHost, onUpdate, onAddPack } = props;
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const own = useOwnPacks(isHost);

  // Everything below is about the sets of the current mode.
  const { mode } = settings;
  const field = mode === 'words' ? 'wordSetIds' : 'locationSetIds';
  const chosenIds = settings[field];
  const builtIn = mode === 'words' ? fromWords(props.wordSets) : fromLocations(props.locationSets);
  const custom = mode === 'words' ? fromWords(props.customWordSets) : fromLocations(props.customSets);
  const ownPacks = own.packs.filter((pack) => pack.type === mode);

  // What the room plays with: the server's copies, so the counts match the dealing.
  const chosen = [...builtIn, ...custom].filter((set) => chosenIds.includes(set.id));
  const total = chosen.reduce((sum, set) => sum + set.size, 0);

  // The host's own packs: those already in the room (even if deleted since), then the rest.
  // A chosen one shows the room's copy (what is dealt); an unchosen one shows the pack as it is
  // now, since switching it on takes a fresh copy.
  const ownSets = [
    ...custom.map((set) => (chosenIds.includes(set.id) ? set : (ownPacks.find((p) => p.id === set.id) ?? set))),
    ...ownPacks.filter((pack) => !custom.some((set) => set.id === pack.id)),
  ];

  async function run(action: () => Promise<SettingsOutcome>) {
    setError('');
    const result = await action();
    if (!result.ok) setError(SETTINGS_ERROR_TEXT[result.error]);
  }

  function toggleSet(id: string) {
    const ids = chosenIds.includes(id) ? chosenIds.filter((x) => x !== id) : [...chosenIds, id];
    void run(() => onUpdate(field === 'wordSetIds' ? { wordSetIds: ids } : { locationSetIds: ids }));
  }

  async function toggleOwn(id: string) {
    const token = loadOwnerToken();
    // Switching off, or a pack this browser doesn't own (anymore): an ordinary setting.
    if (chosenIds.includes(id) || !token || !ownPacks.some((p) => p.id === id)) {
      toggleSet(id);
      return;
    }
    // Switching on takes a fresh copy: edits made since the last time get into the game.
    setBusyId(id);
    await run(() => onAddPack(id, token));
    setBusyId(null);
  }

  function setRow(set: SetRow, onToggle: () => void, disabled = false) {
    const checked = chosenIds.includes(set.id);
    // The last chosen set can't be switched off: a game needs something to deal.
    const isLast = checked && chosenIds.length === 1;
    return (
      <li key={set.id}>
        <label className={isLast ? 'locked' : ''}>
          <input type="checkbox" checked={checked} disabled={isLast || disabled} onChange={onToggle} />
          <span className="toggle-name">{set.name}</span>
          <span className="muted">{set.size}</span>
        </label>
      </li>
    );
  }

  if (!isHost) {
    return (
      <section className="settings">
        <h2>Настройки</h2>
        <p>
          Режим: <b>{MODE_TEXT[mode].name}</b>
        </p>
        <p>
          Игра: <b>{settings.online ? 'Онлайн' : 'Вживую'}</b>
          <br />
          <span className="muted hint-left">{PLAY_HINT[String(settings.online) as 'true' | 'false']}</span>
        </p>
        <p>
          Сложность: <b>{DIFFICULTY_NAME[settings.difficulty]}</b>
          <br />
          <span className="muted hint-left">{spyHintText(mode, settings.difficulty)}</span>
        </p>
        <p>
          Раунд: <b>{settings.roundMinutes} мин</b>
        </p>
        <p>
          {mode === 'words' ? 'Слова' : 'Локации'}: <b>{chosen.map((set) => set.name).join(', ')}</b>{' '}
          <span className="muted">({total})</span>
        </p>
        <p className="muted hint-left">Настройки выбирает хост 👑</p>
      </section>
    );
  }

  return (
    <section className="settings">
      <h2>Настройки</h2>

      <div className="setting">
        <span>Режим</span>
        <div className="segmented two" role="radiogroup" aria-label="Режим">
          {(['locations', 'words'] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={mode === option}
              className={mode === option ? 'selected' : ''}
              onClick={() => void run(() => onUpdate({ mode: option }))}
            >
              {MODE_TEXT[option].name}
            </button>
          ))}
        </div>
        <p className="muted hint-left">
          {mode === 'words' ? 'Мирные знают слово.' : 'Мирные знают локацию и свою роль в ней.'}
        </p>
      </div>

      <div className="setting">
        <span>Как играем</span>
        <div className="segmented two" role="radiogroup" aria-label="Как играем">
          {([false, true] as const).map((online) => (
            <button
              key={String(online)}
              type="button"
              role="radio"
              aria-checked={settings.online === online}
              className={settings.online === online ? 'selected' : ''}
              onClick={() => void run(() => onUpdate({ online }))}
            >
              {online ? 'Онлайн' : 'Вживую'}
            </button>
          ))}
        </div>
        <p className="muted hint-left">{PLAY_HINT[String(settings.online) as 'true' | 'false']}</p>
      </div>

      <div className="setting">
        <span>Сложность для шпиона</span>
        <div className="segmented" role="radiogroup" aria-label="Сложность">
          {SPY_DIFFICULTIES.map((difficulty) => (
            <button
              key={difficulty}
              type="button"
              role="radio"
              aria-checked={settings.difficulty === difficulty}
              className={settings.difficulty === difficulty ? 'selected' : ''}
              onClick={() => void run(() => onUpdate({ difficulty }))}
            >
              {DIFFICULTY_NAME[difficulty]}
            </button>
          ))}
        </div>
        <p className="muted hint-left">{spyHintText(mode, settings.difficulty)}</p>
      </div>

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
          {MODE_TEXT[mode].sets} <span className="muted">· всего {total}</span>
        </span>
        <ul className="toggle-list">{builtIn.map((set) => setRow(set, () => toggleSet(set.id)))}</ul>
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
          {ownSets.length === 0 && !own.failed && `${MODE_TEXT[mode].ownEmpty} `}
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
