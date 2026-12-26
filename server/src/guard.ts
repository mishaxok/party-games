// Stops abuse: guessing room codes, piling up rooms, flooding the server. Everything is counted per
// address and only in memory; the address itself never goes into the log or the database.
// The limits are far above what a table of friends behind one Wi-Fi needs. (Packs: packs/http.ts.)
import type { IncomingHttpHeaders } from 'node:http';
import { isIP } from 'node:net';
import type { Logger } from './logger.js';
import type { BlockKind, Metrics } from './metrics.js';
import { createRateLimiter } from './packs/rateLimit.js';

const MINUTE = 60_000;

export const LIMITS = {
  /** Codes that open nothing, per 10 minutes: typos are fine, trying all 331,776 codes is not. */
  wrongCodes: 30,
  /** New rooms per 10 minutes. */
  newRooms: 20,
  /** Rooms pinned as companies per day: they stay in the database. */
  newCompanies: 20,
  /** Requests to /api per minute. */
  apiRequests: 300,
  /** Phones connected at once. Mobile operators put many people behind one address. */
  connections: 100,
  /** Socket.IO messages from one phone per 5 seconds; over that it is disconnected. */
  messages: 100,
  /** All rooms together, whoever made them: the memory is not endless. */
  rooms: 1000,
};
export type Limits = typeof LIMITS;

export interface Guard {
  limits: Limits;
  /** Has this address tried too many wrong codes? Then even a right one is refused: no more guessing. */
  codesBlocked: (address: string) => boolean;
  wrongCode: (address: string) => void;
  mayCreateRoom: (address: string) => boolean;
  mayPinCompany: (address: string) => boolean;
  /** 0: go ahead; otherwise how many ms to wait. */
  apiWait: (address: string) => number;
  mayConnect: (address: string) => boolean;
  connected: (address: string) => void;
  disconnected: (address: string) => void;
  /** Counts a refusal (metrics), and logs it now and then. */
  report: (kind: BlockKind) => void;
}

export function createGuard(options: {
  log: Logger;
  metrics: Metrics;
  limits?: Partial<Limits>;
  /** Tests pass their own clock. */
  now?: () => number;
}): Guard {
  const limits = { ...LIMITS, ...options.limits };
  const now = options.now ?? Date.now;
  const limiter = (limit: number, windowMs: number) => createRateLimiter({ limit, windowMs, now });
  const wrongCodes = limiter(limits.wrongCodes, 10 * MINUTE);
  const newRooms = limiter(limits.newRooms, 10 * MINUTE);
  const newCompanies = limiter(limits.newCompanies, 24 * 60 * MINUTE);
  const api = limiter(limits.apiRequests, MINUTE);
  const connections = new Map<string, number>();
  const lastLogged = new Map<BlockKind, number>();

  function report(kind: BlockKind): void {
    options.metrics.blocked(kind);
    // Once a minute is enough: a flood must not fill the log as well.
    const last = lastLogged.get(kind);
    if (last !== undefined && now() - last < MINUTE) return;
    lastLogged.set(kind, now());
    options.log.warn({ kind }, 'too many requests, refused');
  }

  /** Reports a refusal and passes the answer on. */
  function check(kind: BlockKind, allowed: boolean): boolean {
    if (!allowed) report(kind);
    return allowed;
  }

  return {
    limits,
    codesBlocked: (address) => !check('room_codes', wrongCodes.wait(address) === 0),
    wrongCode: (address) => void wrongCodes.take(address),
    mayCreateRoom: (address) => check('new_rooms', newRooms.take(address) === 0),
    mayPinCompany: (address) => check('new_companies', newCompanies.take(address) === 0),
    apiWait(address) {
      const wait = api.take(address);
      check('api', wait === 0);
      return wait;
    },
    mayConnect: (address) => check('connections', (connections.get(address) ?? 0) < limits.connections),
    connected: (address) => void connections.set(address, (connections.get(address) ?? 0) + 1),
    disconnected(address) {
      const left = (connections.get(address) ?? 1) - 1;
      if (left > 0) connections.set(address, left);
      else connections.delete(address);
    },
    report,
  };
}

/**
 * Who is asking. Behind Cloudflare (the only way in: the container publishes no ports) the real
 * address is in CF-Connecting-IP; without it (dev, tests) it is the socket's.
 */
export function addressOf(headers: IncomingHttpHeaders, remoteAddress: string | undefined): string {
  const header = headers['cf-connecting-ip'];
  const ip = typeof header === 'string' && isIP(header) ? header : (remoteAddress ?? 'unknown');
  return isIP(ip) === 6 ? network(ip) : ip;
}

/** One home gets a whole /64 of IPv6 addresses, so they count as one: the first four groups. */
function network(ip: string): string {
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (v4) return v4[1]!;
  const [head = '', tail] = ip.toLowerCase().split('%')[0]!.split('::');
  const start = head ? head.split(':') : [];
  const end = tail ? tail.split(':') : [];
  const zeros = tail === undefined ? 0 : Math.max(0, 8 - start.length - end.length);
  const groups = [...start, ...Array<string>(zeros).fill('0'), ...end];
  return `${groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}
