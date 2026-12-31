// Statistics of a company (SPEC 4 "Страница статистики"): what the server counts with SQL
// (server/src/stats/queries.ts, explained in docs/STATS-SQL.md) and the page shows.
import type { PackLang } from './packLimits.js';
import type { SpyMode } from './spy.js';
import type { WhoTitle } from './who.js';

/**
 * Rankings by a share (a win rate, an accuracy…) leave out whoever has fewer cases than this:
 * one round as the spy, won, is "100%" and would top the list by pure luck.
 */
export const MIN_SAMPLE = 3;

export interface CompanyStats {
  /** Finished rounds of the company. */
  rounds: number;
  spyWins: number;
  /** spyWins / rounds, 0…1; null with no rounds yet. */
  spyWinRate: number | null;
  /** Each player as the spy, the best spy first. */
  spies: { name: string; rounds: number; wins: number; winRate: number }[];
  /** Who finds the spy: of a civilian's final votes, the share against the real spy. Best first. */
  detectives: { name: string; votes: number; onSpy: number; accuracy: number }[];
  /** Votes a player gets per round played, the most suspected first. */
  suspects: { name: string; rounds: number; votesAgainst: number; perRound: number }[];
  /** Locations and words by how often the spy wins with them: the hardest for civilians first. */
  items: { mode: SpyMode; item: string; rounds: number; spyWins: number; spyWinRate: number }[];
  /** Who gets asked: times, and the share of all questions of the company. Most asked first. */
  asked: { name: string; timesAsked: number; share: number }[];
}

/** GET: the statistics of the company with this code (anyone who knows the code may see them). `lang`: for the built-in items. */
export function companyStatsPath(code: string, lang?: PackLang): string {
  return `/api/companies/${encodeURIComponent(code)}/stats${lang ? `?lang=${lang}` : ''}`;
}

export interface CompanyStatsResponse {
  company: { code: string; name: string };
  stats: CompanyStats;
}

/** The same for "Кто из нас?". Nothing in it is in any language: the titles are ids. */
export interface WhoCompanyStats {
  /** Finished trips of the company, those cut short too. */
  trips: number;
  /** Everybody who has played, the most titled first, each with their most frequent titles first. */
  players: { name: string; trips: number; titles: { title: WhoTitle; times: number }[] }[];
  /** How often `name` guesses right about `about`, the best first; pairs with at least MIN_SAMPLE guesses. */
  knowing: { name: string; about: string; guesses: number; guessed: number; accuracy: number }[];
}

/** GET: the statistics of the company's "Кто из нас?", for anyone who knows the code. */
export function whoStatsPath(code: string): string {
  return `/api/companies/${encodeURIComponent(code)}/stats/who`;
}

export interface WhoCompanyStatsResponse {
  company: { code: string; name: string };
  stats: WhoCompanyStats;
}

/** No company with this code (never was, or deleted), or too many wrong codes from this address. */
export interface CompanyStatsError {
  error: 'NOT_FOUND' | 'RATE_LIMITED';
}
