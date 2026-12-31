// HTTP API of the statistics: GET /api/companies/:code/stats for "Spy", …/stats/who for "Кто из нас?"
// (types in shared/src/stats.ts).
// Anyone who knows the code may see them: the same people who can come into the company's room
// and see the names there. ?lang=en: the built-in items in that language. Read-only, so no owner token.
// Wrong codes are limited together with those of the rooms (guard.ts): nobody can try them all.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { CompanyStatsError, CompanyStatsResponse, WhoCompanyStatsResponse } from '@party/shared';
import { addressOf, type Guard } from '../guard.js';
import type { CompanyStore } from '../companies/store.js';
import type { Logger } from '../logger.js';
import { parseLang } from '../localText.js';
import type { ItemTranslator } from '../games/spy/content.js';
import { isValidRoomCode } from '../core/rooms.js';
import type { StatsQueries } from './queries.js';
import type { WhoStatsQueries } from './whoQueries.js';

const PATH = /^\/api\/companies\/([^/]*)\/stats(\/who)?$/;

export interface StatsApi {
  /** Handles the request if it is for the statistics; false if it is not. */
  handle(req: IncomingMessage, res: ServerResponse): boolean;
}

export function createStatsApi(
  companies: CompanyStore,
  queries: StatsQueries,
  whoQueries: WhoStatsQueries,
  translateItem: ItemTranslator,
  log: Logger,
  guard: Pick<Guard, 'codesBlocked' | 'wrongCode'>,
): StatsApi {
  return {
    handle(req, res) {
      const [path, query] = (req.url ?? '').split('?');
      const match = PATH.exec(path!);
      if (!match) return false;

      const send = (status: number, body: CompanyStatsResponse | WhoCompanyStatsResponse | CompanyStatsError) => {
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
      const address = addressOf(req.headers, req.socket.remoteAddress);
      if (guard.codesBlocked(address)) {
        send(429, { error: 'RATE_LIMITED' });
        return true;
      }
      const company = isValidRoomCode(code) ? companies.get(code) : undefined;
      if (!company) {
        guard.wrongCode(address);
        send(404, { error: 'NOT_FOUND' });
        return true;
      }
      if (match[2]) {
        const stats = whoQueries.companyStats(code);
        log.info({ room: code, trips: stats.trips }, 'stats read');
        send(200, { company: { code, name: company.name }, stats });
        return true;
      }
      const stats = queries.companyStats(code);
      log.info({ room: code, rounds: stats.rounds }, 'stats read');
      const lang = parseLang(new URLSearchParams(query).get('lang'));
      const items = stats.items.map((row) => ({ ...row, item: translateItem(row.mode, row.item, lang) }));
      send(200, { company: { code, name: company.name }, stats: { ...stats, items } });
      return true;
    },
  };
}
