// The phone remembers which room it plays in, to come back after the screen
// was locked, the tab reloaded or the network dropped.
import type { EnterResult, RoomViewBase, SavedSession } from '@party/shared';

const KEY = 'party:session';
/** The key before the site had several games: a place saved under it is still good. */
const OLD_KEY = 'spy:session';

/** Reads what localStorage had; anything malformed counts as nothing. */
export function parseSavedSession(raw: string | null): SavedSession | null {
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null) return null;
    const { code, playerId, sessionToken, name } = data as Record<string, unknown>;
    if (typeof code !== 'string' || typeof playerId !== 'string' || typeof sessionToken !== 'string') {
      return null;
    }
    // Sessions saved before the name was kept have none: they still come back, just not by name.
    return typeof name === 'string' ? { code, playerId, sessionToken, name } : { code, playerId, sessionToken };
  } catch {
    return null;
  }
}

/** What to remember after coming into a room: the place, and the name to come back by. */
export function sessionToSave(result: Pick<Extract<EnterResult<RoomViewBase, unknown>, { ok: true }>, 'room' | 'playerId' | 'sessionToken'>): SavedSession {
  const name = result.room.players.find((p) => p.id === result.playerId)?.name;
  const session: SavedSession = { code: result.room.code, playerId: result.playerId, sessionToken: result.sessionToken };
  return name ? { ...session, name } : session;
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
    const saved = parseSavedSession(localStorage.getItem(KEY));
    if (saved) return saved;
    const old = parseSavedSession(localStorage.getItem(OLD_KEY));
    if (old) saveSession(old); // moves it to the new key
    return old;
  } catch {
    return null;
  }
}

export function saveSession(session: SavedSession): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(session));
    localStorage.removeItem(OLD_KEY);
  } catch {
    // ignore
  }
}

export function clearSession(): void {
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem(OLD_KEY);
  } catch {
    // ignore
  }
}
