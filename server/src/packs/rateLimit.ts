// "At most N actions per window" for each key (an IP address). Fixed windows: simple, and
// for 30 changes per 10 minutes the worst case (60 at a window edge) is still harmless.

export interface RateLimiter {
  /**
   * Counts one action for the key. 0 means allowed; otherwise the key has used up its window
   * and this many milliseconds are left until a new one starts.
   */
  take(key: string): number;
  /** How long this key still has to wait (0: allowed), without counting anything. */
  wait(key: string): number;
}

export function createRateLimiter(options: {
  limit: number;
  windowMs: number;
  /** Tests pass their own clock. */
  now?: () => number;
}): RateLimiter {
  const now = options.now ?? Date.now;
  const windows = new Map<string, { start: number; count: number }>();

  return {
    wait(key) {
      const window = windows.get(key);
      const left = window ? window.start + options.windowMs - now() : 0;
      return window && window.count >= options.limit ? Math.max(0, left) : 0;
    },

    take(key) {
      const time = now();
      // Forget finished windows now and then, so the map doesn't grow forever.
      if (windows.size > 1000) {
        for (const [k, w] of windows) if (time - w.start >= options.windowMs) windows.delete(k);
      }
      const window = windows.get(key);
      if (!window || time - window.start >= options.windowMs) {
        windows.set(key, { start: time, count: 1 });
        return 0;
      }
      if (window.count >= options.limit) return window.start + options.windowMs - time;
      window.count++;
      return 0;
    },
  };
}
