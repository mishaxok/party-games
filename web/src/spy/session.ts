// The phone remembers which room it plays in, to come back after the screen
// was locked, the tab reloaded or the network dropped.
import type { SavedSession } from '@party/shared';

const KEY = 'spy:session';

/** Reads what localStorage had; anything malformed counts as nothing. */
export function parseSavedSession(raw: string | null): SavedSession | null {
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null) return null;
    const { code, playerId, sessionToken } = data as Record<string, unknown>;
    if (typeof code !== 'string' || typeof playerId !== 'string' || typeof sessionToken !== 'string') {
      return null;
    }
    return { code, playerId, sessionToken };
  } catch {
    return null;
  }
}

/**
 * Should the app go back to the saved room? Yes, unless the page was opened
 * with an invite to a different room: then the invite wins.
 */
export function shouldResume(saved: SavedSession, codeFromUrl: string): boolean {
  const urlCode = codeFromUrl.trim().toUpperCase();
  return urlCode === '' || urlCode === saved.code;
}

// localStorage can throw (private mode, storage full): the game still works without it.
export function loadSession(): SavedSession | null {
  try {
    return parseSavedSession(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

export function saveSession(session: SavedSession): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(session));
  } catch {
    // ignore
  }
}

export function clearSession(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
