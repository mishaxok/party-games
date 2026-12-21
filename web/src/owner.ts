// The owner token: this browser's secret key to what it made (its packs and its companies).
// The server issues it with the first pack or company; only the server ever gets it back.
// The key keeps its old name: browsers that made packs before companies existed still own them.
const OWNER_TOKEN_KEY = 'packs:ownerToken';

/** null without a token yet, or when localStorage is off (private mode in some browsers). */
export function loadOwnerToken(): string | null {
  try {
    return localStorage.getItem(OWNER_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function saveOwnerToken(token: string): void {
  try {
    localStorage.setItem(OWNER_TOKEN_KEY, token);
  } catch {
    // Can't remember it: this browser just won't be recognised as the owner next time.
  }
}
