// HTTP API of the packs: /api/packs (see the types in shared/src/packs.ts).
//   GET    /api/packs       your packs
//   GET    /api/packs/:id   one of your packs
//   POST   /api/packs       create (no token yet → the answer carries a new one)
//   PUT    /api/packs/:id   change
//   DELETE /api/packs/:id   delete
// The owner proves themselves with "Authorization: Bearer <token>"; the database keeps only
// a hash of it. Someone else's pack answers NOT_FOUND, exactly like a missing one.
import { randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  PACK_LIMITS,
  PACKS_API,
  type PackApiError,
  type PackApiErrorCode,
  type PackListResponse,
  type PackResponse,
} from '@party/shared';
import type { Logger } from '../logger.js';
import { createRateLimiter, type RateLimiter } from './rateLimit.js';
import type { PackChangeResult, PackStore } from './store.js';

/** 32 random bytes, base64url: what the server issues, and the only shape it accepts. */
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
/** The biggest valid pack (200 items with 10 roles) is well below this. */
const MAX_BODY_BYTES = 256 * 1024;

export function newOwnerToken(): string {
  return randomBytes(32).toString('base64url');
}

export interface PacksApi {
  /** Handles the request if it is for /api/packs; false if it is not. */
  handle(req: IncomingMessage, res: ServerResponse): Promise<boolean>;
}

export function createPacksApi(
  store: PackStore,
  log: Logger,
  limiter: RateLimiter = createRateLimiter({
    limit: PACK_LIMITS.changesPerIp,
    windowMs: PACK_LIMITS.changesWindowMinutes * 60_000,
  }),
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
    const send = (status: number, body?: PackApiError | PackListResponse | PackResponse) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(body === undefined ? undefined : JSON.stringify(body));
    };
    const fail = (status: number, error: PackApiErrorCode) => send(status, { error });

    let id: string | null = null;
    if (path !== PACKS_API) {
      try {
        id = decodeURIComponent(path.slice(PACKS_API.length + 1));
      } catch {
        return fail(404, 'NOT_FOUND'); // a broken %-escape
      }
      if (id === '' || id.includes('/')) return fail(404, 'NOT_FOUND');
    }

    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : null;
    if (token !== null && !TOKEN.test(token)) return fail(401, 'UNAUTHORIZED');

    const method = req.method ?? 'GET';

    // ---- reading ----
    if (method === 'GET') {
      if (id === null) return send(200, { packs: token ? store.listOwned(token) : [] });
      const pack = token ? store.listOwned(token).find((p) => p.id === id) : undefined;
      return pack ? send(200, { pack }) : fail(404, 'NOT_FOUND');
    }

    // ---- changing ----
    const allowed = id === null ? method === 'POST' : method === 'PUT' || method === 'DELETE';
    if (!allowed) {
      res.setHeader('Allow', id === null ? 'GET, POST' : 'GET, PUT, DELETE');
      return fail(405, 'BAD_REQUEST');
    }
    // Behind Cloudflare (the only way in: the container publishes no ports) the real address is
    // in CF-Connecting-IP; without it (dev, tests) it is the socket's address.
    const ip = String(req.headers['cf-connecting-ip'] ?? req.socket.remoteAddress ?? 'unknown');
    const waitMs = limiter.take(ip);
    if (waitMs > 0) {
      log.warn('pack changes rate limited');
      const retryAfter = Math.ceil(waitMs / 1000);
      res.setHeader('Retry-After', String(retryAfter));
      return send(429, { error: 'RATE_LIMITED', retryAfter } satisfies PackApiError);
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
