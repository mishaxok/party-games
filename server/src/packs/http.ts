// HTTP API of the packs: /api/packs (see the types in shared/src/packs.ts).
//   GET    /api/packs       your packs
//   GET    /api/packs/:id   one of your packs
//   POST   /api/packs       create (no token yet → the answer carries a new one)
//   PUT    /api/packs/:id   change
//   DELETE /api/packs/:id   delete
//   POST   /api/packs/:id/share      get a code for friends (DELETE turns it off)
//   GET    /api/packs/shared/:code   what pack a code opens; POST makes your own copy of it
// The owner proves themselves with "Authorization: Bearer <token>"; the database keeps only
// a hash of it. Someone else's pack answers NOT_FOUND, exactly like a missing one.
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  PACK_LIMITS,
  PACKS_API,
  type PackApiError,
  type PackApiErrorCode,
  type PackListResponse,
  type PackResponse,
  type SharedPackResponse,
  type SharePackResponse,
} from '@party/shared';
import type { Logger } from '../logger.js';
import { isOwnerToken, newOwnerToken } from '../owner.js';
import { addressOf } from '../guard.js';
import type { BlockKind } from '../metrics.js';
import { createRateLimiter, type RateLimiter } from './rateLimit.js';
import type { PackChangeResult, PackStore } from './store.js';

/** The biggest valid pack (200 items with 10 roles) is well below this. */
const MAX_BODY_BYTES = 256 * 1024;

export interface PacksApi {
  /** Handles the request if it is for /api/packs; false if it is not. */
  handle(req: IncomingMessage, res: ServerResponse): Promise<boolean>;
}

export function createPacksApi(
  store: PackStore,
  log: Logger,
  {
    limiter = createRateLimiter({
      limit: PACK_LIMITS.changesPerIp,
      windowMs: PACK_LIMITS.changesWindowMinutes * 60_000,
    }),
    /** Counts only wrong codes: friends on one Wi-Fi may use a right one as often as they like. */
    wrongCodes = createRateLimiter({
      limit: PACK_LIMITS.wrongCodesPerIp,
      windowMs: PACK_LIMITS.changesWindowMinutes * 60_000,
    }),
    newPacks = createRateLimiter({ limit: PACK_LIMITS.newPacksPerDay, windowMs: 24 * 60 * 60_000 }),
    report = () => {},
  }: {
    limiter?: RateLimiter;
    wrongCodes?: RateLimiter;
    newPacks?: RateLimiter;
    /** Counts refusals (guard.ts). */
    report?: (kind: BlockKind) => void;
  } = {},
): PacksApi {
  return {
    async handle(req, res) {
      const path = (req.url ?? '').split('?')[0]!;
      if (path !== PACKS_API && !path.startsWith(`${PACKS_API}/`)) return false;
      await route(req, res, path);
      return true;
    },
  };

  async function route(req: IncomingMessage, res: ServerResponse, path: string): Promise<void> {
    const send = (status: number, body?: PackApiError | PackListResponse | PackResponse | SharePackResponse | SharedPackResponse) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(body === undefined ? undefined : JSON.stringify(body));
    };
    const fail = (status: number, error: PackApiErrorCode) => send(status, { error });

    let id: string | null = null;
    /** /shared/:code */
    let code: string | null = null;
    /** /:id/share */
    let sharing = false;
    if (path !== PACKS_API) {
      try {
        const parts = path.slice(PACKS_API.length + 1).split('/').map(decodeURIComponent);
        if (parts.length === 2 && parts[0] === 'shared') code = parts[1]!;
        else if (parts.length === 2 && parts[1] === 'share') [id, sharing] = [parts[0]!, true];
        else if (parts.length === 1) id = parts[0]!;
      } catch {
        return fail(404, 'NOT_FOUND'); // a broken %-escape
      }
      if (!id && !code) return fail(404, 'NOT_FOUND');
    }

    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : null;
    if (token !== null && !isOwnerToken(token)) return fail(401, 'UNAUTHORIZED');

    const method = req.method ?? 'GET';
    const ip = addressOf(req.headers, req.socket.remoteAddress);
    const tooMany = (waitMs: number) => {
      const retryAfter = Math.ceil(waitMs / 1000);
      res.setHeader('Retry-After', String(retryAfter));
      send(429, { error: 'RATE_LIMITED', retryAfter });
    };

    // ---- a friend's code ----
    if (code !== null && (method === 'GET' || method === 'POST')) {
      const blockedMs = wrongCodes.wait(ip);
      if (blockedMs > 0) {
        report('pack_codes');
        return tooMany(blockedMs);
      }
      const pack = store.findShared(code);
      if (!pack) {
        wrongCodes.take(ip);
        return fail(404, 'NOT_FOUND');
      }
      if (method === 'GET') {
        return send(200, { shared: { title: pack.title, type: pack.type, itemCount: pack.items.length } });
      }
    }

    // ---- reading ----
    if (method === 'GET' && !sharing) {
      if (id === null) return send(200, { packs: token ? store.listOwned(token) : [] });
      const pack = token ? store.listOwned(token).find((p) => p.id === id) : undefined;
      return pack ? send(200, { pack }) : fail(404, 'NOT_FOUND');
    }

    // ---- changing ----
    const allowed = code !== null
      ? method === 'POST'
      : sharing
        ? method === 'POST' || method === 'DELETE'
        : id === null
          ? method === 'POST'
          : method === 'PUT' || method === 'DELETE';
    if (!allowed) {
      res.setHeader('Allow', sharing ? 'POST, DELETE' : id === null ? 'GET, POST' : 'GET, PUT, DELETE');
      return fail(405, 'BAD_REQUEST');
    }
    const waitMs = limiter.take(ip);
    if (waitMs > 0) {
      report('pack_changes');
      return tooMany(waitMs);
    }
    // New packs stay in the database, so there is a limit for a day as well.
    if (method === 'POST' && !sharing) {
      const dayMs = newPacks.take(ip);
      if (dayMs > 0) {
        report('pack_changes');
        return tooMany(dayMs);
      }
    }

    // The code itself never goes into the log: it opens the pack.
    if (code !== null) {
      const owner = token ?? newOwnerToken();
      const result = store.copyShared(owner, code);
      if (result.ok) log.info({ pack: result.pack.id, items: result.pack.items.length }, 'shared pack copied');
      return answer(result, 201, token ? undefined : owner);
    }
    if (sharing && method === 'POST') {
      const shareCode = token && store.share(token, id!);
      if (!shareCode) return fail(404, 'NOT_FOUND');
      log.info({ pack: id }, 'pack shared');
      return send(200, { code: shareCode });
    }
    if (sharing) {
      if (!token || !store.unshare(token, id!)) return fail(404, 'NOT_FOUND');
      log.info({ pack: id }, 'pack no longer shared');
      return send(204);
    }

    if (method === 'DELETE') {
      if (!token || !store.remove(token, id!)) return fail(404, 'NOT_FOUND');
      log.info({ pack: id }, 'pack deleted');
      return send(204);
    }

    // POST / PUT: a JSON body. A form from another site can't send application/json
    // without asking first (CORS), and we never answer such questions.
    if (!(req.headers['content-type'] ?? '').startsWith('application/json')) {
      return fail(415, 'BAD_REQUEST');
    }
    const body = await readJson(req);
    if (body === TOO_LARGE) {
      res.setHeader('Connection', 'close'); // don't read the rest of it
      return fail(413, 'TOO_LARGE');
    }
    if (body === NOT_JSON) return fail(400, 'BAD_REQUEST');

    if (method === 'PUT') {
      if (!token) return fail(404, 'NOT_FOUND');
      const result = store.update(token, id!, body);
      if (result.ok) log.info({ pack: result.pack.id, items: result.pack.items.length }, 'pack updated');
      return answer(result, 200);
    }

    // POST: the first pack of a new owner gets a new token.
    const owner = token ?? newOwnerToken();
    const result = store.create(owner, body);
    if (result.ok) log.info({ pack: result.pack.id, items: result.pack.items.length }, 'pack created');
    return answer(result, 201, token ? undefined : owner);

    function answer(result: PackChangeResult, status: number, ownerToken?: string): void {
      if (result.ok) send(status, ownerToken ? { pack: result.pack, ownerToken } : { pack: result.pack });
      else if (result.error === 'INVALID') send(400, { error: 'INVALID', issues: result.issues });
      else if (result.error === 'TOO_MANY_PACKS') fail(409, 'TOO_MANY_PACKS');
      else fail(404, 'NOT_FOUND');
    }
  }
}

const TOO_LARGE = Symbol('too large');
const NOT_JSON = Symbol('not json');

/** The body as JSON; stops reading as soon as it is too big. */
async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) return TOO_LARGE;
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    return NOT_JSON;
  }
}
