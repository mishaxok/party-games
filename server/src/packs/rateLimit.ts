// "At most N actions per window" for each key (an IP address). Fixed windows: simple, and
// for 30 changes per 10 minutes the worst case (60 at a window edge) is still harmless.

export interface RateLimiter {
  /** Counts one action for the key; false if the key has used up its window. */
  take(key: string): boolean;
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
    take(key) {
      const time = now();
      // Forget finished windows now and then, so the map doesn't grow forever.
      if (windows.size > 1000) {
        for (const [k, w] of windows) if (time - w.start >= options.windowMs) windows.delete(k);
      }
      const window = windows.get(key);
      if (!window || time - window.start >= options.windowMs) {
        windows.set(key, { start: time, count: 1 });
        return true;
      }
      if (window.count >= options.limit) return false;
      window.count++;
      return true;
    },
  };
}
