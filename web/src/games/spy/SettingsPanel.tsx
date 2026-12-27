import { useEffect, useState } from 'react';
import {
  PACK_GROUPS,
  ROUND_MINUTES_OPTIONS,
  SPY_DIFFICULTIES,
  type LocationSetInfo,
  type PackGroup,
  type PackType,
  type RoomSettings,
  type WordSetInfo,
} from '@party/shared';
import { loadOwnerToken } from '../../owner';
import { listPacks } from '../../packs/api';
import { useT } from '../../i18n';
import type { SettingsOutcome } from '../../room/outcomes';
import { spyHintText } from './rules';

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
  /** Built-in sets only. */
  group?: PackGroup;
}

const fromLocations = (sets: LocationSetInfo[]): SetRow[] =>
  sets.map((s) => ({ id: s.id, name: s.name, size: s.locationCount, group: s.group }));
const fromWords = (sets: WordSetInfo[]): SetRow[] => sets.map((s) => ({ id: s.id, name: s.name, size: s.wordCount, group: s.group }));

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
    // A pack made in another tab (the packs page opens in one) shows up on return.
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
  const t = useT();
  const text = t.settings;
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
  const groups = PACK_GROUPS.map((group) => ({ group, sets: builtIn.filter((set) => set.group === group) })).filter(
    ({ sets }) => sets.length > 0,
  );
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
    if (!result.ok) setError(t.errors.settings[result.error]);
  }

  function toggleSet(id: string) {
    choose(chosenIds.includes(id) ? chosenIds.filter((x) => x !== id) : [...chosenIds, id]);
  }

  /** All of these sets, or, if they are all chosen already, none of them. */
  function toggleMany(sets: SetRow[]) {
    const ids = sets.map((set) => set.id);
    const others = chosenIds.filter((id) => !ids.includes(id));
    if (!allChosen(sets)) choose([...others, ...ids]);
    // Something has to stay chosen, or there would be nothing to deal: the first set.
    else choose(others.length > 0 ? others : ids.slice(0, 1));
  }

  const allChosen = (sets: SetRow[]) => sets.every((set) => chosenIds.includes(set.id));

  function choose(ids: string[]) {
    void run(() => onUpdate(field === 'wordSetIds' ? { wordSetIds: ids } : { locationSetIds: ids }));
  }

  /** "All" / "None" next to a heading; `about` says which sets, for screen readers. */
  function manyButton(sets: SetRow[], about: string) {
    const label = allChosen(sets) ? text.selectNone : text.selectAll;
    // The only chosen set: "none" would change nothing.
    const stuck = allChosen(sets) && chosenIds.length === 1;
    return (
      <button type="button" className="quiet" aria-label={`${label}: ${about}`} disabled={stuck} onClick={() => toggleMany(sets)}>
        {label}
      </button>
    );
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
        <h2>{text.title}</h2>
        <p>
          {text.mode}: <b>{text.modes[mode]}</b>
        </p>
        <p>
          {text.game}: <b>{settings.online ? text.online : text.live}</b>
          <br />
          <span className="muted hint-left">{settings.online ? text.onlineHint : text.liveHint}</span>
        </p>
        <p>
          {text.difficulty}: <b>{text.difficulties[settings.difficulty]}</b>
          <br />
          <span className="muted hint-left">{spyHintText(t, mode, settings.difficulty)}</span>
        </p>
        <p>
          {text.round}: <b>{text.minutes(settings.roundMinutes)}</b>
        </p>
        <p>
          {text.modes[mode]}: <b>{chosen.map((set) => set.name).join(', ')}</b>{' '}
          <span className="muted">({total})</span>
        </p>
        <p className="muted hint-left">{text.hostOnly}</p>
      </section>
    );
  }

  return (
    <section className="settings">
      <h2>{text.title}</h2>

      <div className="setting">
        <span>{text.mode}</span>
        <div className="segmented" role="radiogroup" aria-label={text.mode}>
          {(['locations', 'words'] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={mode === option}
              className={mode === option ? 'selected' : ''}
              onClick={() => void run(() => onUpdate({ mode: option }))}
            >
              {text.modes[option]}
            </button>
          ))}
        </div>
        <p className="muted hint-left">{text.modeHint[mode]}</p>
      </div>

      <div className="setting">
        <span>{text.how}</span>
        <div className="segmented" role="radiogroup" aria-label={text.how}>
          {([false, true] as const).map((online) => (
            <button
              key={String(online)}
              type="button"
              role="radio"
              aria-checked={settings.online === online}
              className={settings.online === online ? 'selected' : ''}
              onClick={() => void run(() => onUpdate({ online }))}
            >
              {online ? text.online : text.live}
            </button>
          ))}
        </div>
        <p className="muted hint-left">{settings.online ? text.onlineHint : text.liveHint}</p>
      </div>

      <div className="setting">
        <span>{text.difficultyForSpy}</span>
        <div className="segmented" role="radiogroup" aria-label={text.difficulty}>
          {SPY_DIFFICULTIES.map((difficulty) => (
            <button
              key={difficulty}
              type="button"
              role="radio"
              aria-checked={settings.difficulty === difficulty}
              className={settings.difficulty === difficulty ? 'selected' : ''}
              onClick={() => void run(() => onUpdate({ difficulty }))}
            >
              {text.difficulties[difficulty]}
            </button>
          ))}
        </div>
        <p className="muted hint-left">{spyHintText(t, mode, settings.difficulty)}</p>
      </div>

      <div className="setting">
        <span>{text.roundLength}</span>
        <div className="segmented" role="radiogroup" aria-label={text.roundLength}>
          {ROUND_MINUTES_OPTIONS.map((minutes) => (
            <button
              key={minutes}
              type="button"
              role="radio"
              aria-checked={settings.roundMinutes === minutes}
              className={settings.roundMinutes === minutes ? 'selected' : ''}
              onClick={() => void run(() => onUpdate({ roundMinutes: minutes }))}
            >
              {text.minutes(minutes)}
            </button>
          ))}
        </div>
      </div>

      <div className="setting">
        <div className="sets-heading">
          <span>
            {text.sets[mode]} <span className="muted">· {text.total(total)}</span>
          </span>
          {manyButton(builtIn, text.sets[mode])}
        </div>
        {groups.map(({ group, sets }) => (
          <section key={group} className="set-group" aria-label={text.groups[group]}>
            <div className="sets-heading">
              <h3>{text.groups[group]}</h3>
              {sets.length > 1 && manyButton(sets, text.groups[group])}
            </div>
            <ul className="toggle-list">{sets.map((set) => setRow(set, () => toggleSet(set.id)))}</ul>
          </section>
        ))}
      </div>

      <div className="setting">
        <span>{text.myPacks}</span>
        {ownSets.length > 0 && (
          <ul className="toggle-list">
            {ownSets.map((set) => setRow(set, () => void toggleOwn(set.id), busyId !== null))}
          </ul>
        )}
        {own.failed && <p className="muted hint-left">{text.packsFailed}</p>}
        <p className="muted hint-left">
          {ownSets.length === 0 && !own.failed && `${text.noOwn[mode]} `}
          <a className="pack-link" href="/packs" target="_blank" rel="noopener">
            {ownSets.length === 0 ? text.createPack : text.openPacks}
          </a>
          {ownSets.length === 0 && text.createPackThen}
        </p>
      </div>

      {error && <p className="error">{error}</p>}
    </section>
  );
}
