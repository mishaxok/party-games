// Parts of the site kept in files of their own and loaded when needed: a game's screens, the pack
// editor, the statistics. After a deploy such a file may be gone (its name changes with its content)
// while the page that asks for it is still the old one: then the page reloads, once.
import { useEffect, useState } from 'react';

/** What loading needs from the browser; tests bring their own. */
export interface Browser {
  /** The network is there and so is the server: then a file that doesn't load is really gone. */
  serverAnswers: () => Promise<boolean>;
  /** Until it is worth trying again. */
  wait: () => Promise<void>;
  /** Has the page been reloaded because of this part already? */
  reloadedFor: (id: string) => boolean;
  /** false: can't remember it, so reloading could go on forever. */
  remember: (id: string) => boolean;
  forget: (id: string) => void;
  reload: () => void;
}

const RETRY_MS = 3000;
const keyOf = (id: string) => `party:reloaded:${id}`;

// sessionStorage: this tab only, and it outlives a reload.
const browser: Browser = {
  async serverAnswers() {
    try {
      return (await fetch('/health', { cache: 'no-store' })).ok;
    } catch {
      return false;
    }
  },
  wait: () =>
    new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        window.removeEventListener('online', done);
        resolve();
      };
      const timer = setTimeout(done, RETRY_MS);
      window.addEventListener('online', done);
    }),
  reloadedFor(id) {
    try {
      return sessionStorage.getItem(keyOf(id)) !== null;
    } catch {
      return false;
    }
  },
  remember(id) {
    try {
      sessionStorage.setItem(keyOf(id), '1');
      return true;
    } catch {
      return false;
    }
  },
  forget(id) {
    try {
      sessionStorage.removeItem(keyOf(id));
    } catch {
      // Then it was never remembered.
    }
  },
  reload: () => window.location.reload(),
};

/**
 * No connection: waits for it, however long. The file is gone: reloads the page, and if that has
 * been tried already, fails. Never answers when the page is about to reload.
 */
export async function loadPart<T>(id: string, load: () => Promise<T>, env: Browser = browser): Promise<T> {
  let secondTry = false;
  for (;;) {
    try {
      const value = await load();
      env.forget(id);
      return value;
    } catch (error) {
      if (!(await env.serverAnswers())) {
        await env.wait();
        continue;
      }
      // The connection may have blinked just for this file.
      if (!secondTry) {
        secondTry = true;
        continue;
      }
      if (env.reloadedFor(id) || !env.remember(id)) throw error;
      env.reload();
      return new Promise<never>(() => undefined);
    }
  }
}

export interface Part<T> {
  /** Starts loading, if nobody has yet. Ends when it is clear how it went. */
  settled: () => Promise<void>;
  /** undefined: not loaded yet. */
  value?: T;
  failed: boolean;
}

/** `id`: different for every part, so that one never counts as the reload of another. */
export function part<T>(id: string, load: () => Promise<T>): Part<T> {
  let loading: Promise<void> | undefined;
  const self: Part<T> = {
    failed: false,
    settled: () =>
      (loading ??= loadPart(id, load).then(
        (value) => void (self.value = value),
        () => void (self.failed = true),
      )),
  };
  return self;
}

/** The part as it is now; loads it and renders again when it is there. */
export function usePart<T>(wanted: Part<T>): Pick<Part<T>, 'value' | 'failed'> {
  const [, renderAgain] = useState(0);
  useEffect(() => {
    let gone = false;
    // Even if it is there already: it may have come between the render and now.
    void wanted.settled().then(() => {
      if (!gone) renderAgain((n) => n + 1);
    });
    return () => {
      gone = true;
    };
  }, [wanted]);
  return wanted;
}
