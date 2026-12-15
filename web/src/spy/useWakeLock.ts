import { useEffect } from 'react';

/**
 * Keeps the screen on while `active`: a locked phone drops its connection,
 * and nobody wants to unlock it every 30 seconds mid-round.
 * The browser releases the lock whenever the page is hidden, so it is taken
 * again each time the page comes back. Unsupported browsers just skip it.
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;

    let lock: WakeLockSentinel | null = null;
    let stopped = false;

    async function acquire() {
      if (stopped || document.visibilityState !== 'visible' || lock) return;
      try {
        lock = await navigator.wakeLock.request('screen');
        lock.addEventListener('release', () => {
          lock = null;
        });
        if (stopped) void lock.release();
      } catch {
        // Denied (battery saver, no user gesture yet…): the game works anyway.
      }
    }

    const onVisible = () => void acquire();
    document.addEventListener('visibilitychange', onVisible);
    // Some browsers want a user gesture first: try again on the next tap.
    document.addEventListener('pointerdown', onVisible);
    void acquire();

    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisible);
      document.removeEventListener('pointerdown', onVisible);
      void lock?.release();
      lock = null;
    };
  }, [active]);
}
