// HTTP API of the statistics: GET /api/companies/:code/stats (types in shared/src/stats.ts).
// Anyone who knows the code may see them: the same people who can come into the company's room
// and see the names there. Read-only, so no owner token and no rate limit.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { CompanyStatsError, CompanyStatsResponse } from '@party/shared';
import type { CompanyStore } from '../companies/store.js';
import type { Logger } from '../logger.js';
import { isValidRoomCode } from '../spy/rooms.js';
import type { StatsQueries } from './queries.js';

const PATH = /^\/api\/companies\/([^/]*)\/stats$/;

export interface StatsApi {
  /** Handles the request if it is for the statistics; false if it is not. */
  handle(req: IncomingMessage, res: ServerResponse): boolean;
}

export function createStatsApi(companies: CompanyStore, queries: StatsQueries, log: Logger): StatsApi {
  return {
    handle(req, res) {
      const match = PATH.exec((req.url ?? '').split('?')[0]!);
      if (!match) return false;

      const send = (status: number, body: CompanyStatsResponse | CompanyStatsError) => {
        res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify(body));
      };
      if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        send(405, { error: 'NOT_FOUND' });
        return true;
      }
      // Codes are 4 capital letters; anything else can't be a company (and never reaches SQL).
      const code = match[1]!;
      const company = isValidRoomCode(code) ? companies.get(code) : undefined;
      if (!company) {
        send(404, { error: 'NOT_FOUND' });
        return true;
      }
      const stats = queries.companyStats(code);
      log.info({ room: code, rounds: stats.rounds }, 'stats read');
      send(200, { company: { code, name: company.name }, stats });
      return true;
    },
  };
}
