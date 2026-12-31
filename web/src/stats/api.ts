// Reading a company's statistics (server/src/stats/http.ts).

/** What this address answers, or 'NOT_FOUND' (no such company). Throws when the server can't be reached. */
export async function fetchStats<Data>(path: string): Promise<Data | 'NOT_FOUND'> {
  const res = await fetch(path, { headers: { Accept: 'application/json' } });
  if (res.status === 404) return 'NOT_FOUND';
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as Data;
}
