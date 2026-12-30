import { useState } from 'react';
import type { WhoPackInfo, WhoProgram } from '@party/shared';
import { useT } from '../../i18n';
import { loadOwnerToken } from '../../owner';
import { useOwnPacks } from '../../packs/useOwnPacks';
import { useWhoTexts } from './texts';

/** The programmes that have the questions a pack can bring. */
export const PROGRAMS_WITH_OWN = ['trip', 'jokes', 'sync'] as const satisfies readonly WhoProgram[];
export type ProgramWithOwn = (typeof PROGRAMS_WITH_OWN)[number];

interface Props {
  program: ProgramWithOwn;
  /** The copies the room has, chosen or not. */
  inRoom: readonly WhoPackInfo[];
  chosenIds: readonly string[];
  onChoose: (ids: string[]) => Promise<void>;
  /** Copies one of the host's packs into the room and chooses it. */
  onAdd: (packId: string, ownerToken: string) => Promise<void>;
}

/** The host's own packs of questions, as in the lobby of "Spy": none has to be chosen here. */
export function OwnPacks({ program, inRoom, chosenIds, onChoose, onAdd }: Props) {
  const t = useT().settings;
  const text = useWhoTexts().settings;
  const own = useOwnPacks(true);
  const [busy, setBusy] = useState(false);
  const mine = own.packs.filter((pack) => pack.type === 'questions');

  // Those already in the room (even if deleted since), then the rest. A chosen one shows the room's copy,
  // an unchosen one the pack as it is now: switching it on takes a fresh copy.
  const rows = [
    ...inRoom.map(({ id, title, questions }) => {
      const now = chosenIds.includes(id) ? undefined : mine.find((pack) => pack.id === id);
      return now ?? { id, name: title, size: questions };
    }),
    ...mine.filter((pack) => !inRoom.some(({ id }) => id === pack.id)),
  ];

  async function toggle(id: string) {
    const token = loadOwnerToken();
    setBusy(true);
    if (chosenIds.includes(id)) await onChoose(chosenIds.filter((other) => other !== id));
    else if (token && mine.some((pack) => pack.id === id)) await onAdd(id, token);
    else await onChoose([...chosenIds, id]);
    setBusy(false);
  }

  return (
    <div className="setting">
      <span>{text.ownPacks}</span>
      {rows.length > 0 && (
        <>
          <ul className="toggle-list" aria-label={text.ownPacks}>
            {rows.map(({ id, name, size }) => (
              <li key={id}>
                <label>
                  <input type="checkbox" checked={chosenIds.includes(id)} disabled={busy} onChange={() => void toggle(id)} />
                  <span className="toggle-name">{name}</span>
                  <span className="muted">{size}</span>
                </label>
              </li>
            ))}
          </ul>
          <p className="muted hint-left">{text.ownHint[program]}</p>
        </>
      )}
      {own.failed && <p className="muted hint-left">{t.packsFailed}</p>}
      <p className="muted hint-left">
        {rows.length === 0 && !own.failed && `${text.noOwn} `}
        <a className="pack-link" href="/packs" target="_blank" rel="noopener">
          {rows.length === 0 ? t.createPack : t.openPacks}
        </a>
        {rows.length === 0 && t.createPackThen}
      </p>
    </div>
  );
}
