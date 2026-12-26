// Reading a company's statistics (server/src/stats/http.ts).
import { companyStatsPath, type CompanyStatsResponse, type PackLang } from '@party/shared';

/** The statistics, or 'NOT_FOUND' (no such company). Throws when the server can't be reached. */
export async function fetchCompanyStats(code: string, lang: PackLang): Promise<CompanyStatsResponse | 'NOT_FOUND'> {
  const res = await fetch(companyStatsPath(code, lang), { headers: { Accept: 'application/json' } });
  if (res.status === 404) return 'NOT_FOUND';
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as CompanyStatsResponse;
}
