// The host's own packs in the lobby of any game.
import { useEffect, useState } from 'react';
import type { PackType } from '@party/shared';
import { listPacks } from './api';

export interface OwnPackRow {
  id: string;
  name: string;
  size: number;
  type: PackType;
}

/** The host's own packs, from /api/packs; refreshed when they come back to this tab. */
export function useOwnPacks(enabled: boolean): { packs: OwnPackRow[]; failed: boolean } {
  const [packs, setPacks] = useState<OwnPackRow[]>([]);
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
