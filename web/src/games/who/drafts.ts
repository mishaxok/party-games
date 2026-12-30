// Sends what is being typed, so that it counts when the time runs out and is there after a reload.

/** While the player types, not more often than this: a reload loses what is newer. */
export const DRAFT_EVERY_MS = 1000;
/** The last one leaves this long before the end: it needs time to get there. */
export const LAST_DRAFT_MS = 500;
const SOONEST_MS = 100;

export interface Drafts<Typed = string[]> {
  changed: (texts: Typed) => void;
  /** Now: the player is leaving the page, maybe for good. */
  flush: () => void;
  /** The answer itself has gone, or the step is over: a late draft would take the answer back. */
  stop: () => void;
}

export function createDrafts<Typed = string[]>(options: {
  /** false: it never got there, and is worth another try. */
  send: (texts: Typed) => Promise<boolean>;
  /** How long is left; null: as long as they like. */
  timeLeft: () => number | null;
}): Drafts<Typed> {
  let waiting: Typed | null = null;
  let lastSent: Typed | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function schedule(texts: Typed): void {
    waiting = texts;
    if (timer !== undefined) return;
    const left = options.timeLeft() ?? Infinity;
    timer = setTimeout(flush, Math.max(Math.min(DRAFT_EVERY_MS, left - LAST_DRAFT_MS), SOONEST_MS));
  }

  function flush(): void {
    clearTimeout(timer);
    timer = undefined;
    if (waiting === null) return;
    const texts = waiting;
    [waiting, lastSent] = [null, texts];
    void options.send(texts).then((arrived) => {
      // Only if there is nothing newer.
      if (!arrived && lastSent === texts && waiting === null) schedule(texts);
    });
  }

  return {
    changed: schedule,
    flush,
    stop() {
      clearTimeout(timer);
      timer = undefined;
      [waiting, lastSent] = [null, null];
    },
  };
}
