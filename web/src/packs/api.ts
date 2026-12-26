// Talking to /api/packs (server/src/packs/http.ts). The owner token (../owner.ts) is the only
// key to the player's packs: it goes to our server only.
import {
  PACK_LIMITS,
  PACKS_API,
  type Pack,
  type PackApiError,
  type PackApiErrorCode,
  type PackInput,
  type PackIssue,
  type PackListResponse,
  type PackResponse,
  type SharedPackInfo,
  type SharedPackResponse,
  type SharePackResponse,
} from '@party/shared';
import { loadOwnerToken, saveOwnerToken } from '../owner';
import { plural } from '../spy/plural';


export const PACK_ERROR_TEXT: Record<PackApiErrorCode | 'NETWORK', string> = {
  INVALID: 'Пак не прошёл проверку',
  TOO_MANY_PACKS: `Можно хранить не больше ${PACK_LIMITS.packsPerOwner} паков — удали ненужный`,
  NOT_FOUND: 'Пак не найден — возможно, его уже удалили',
  UNAUTHORIZED: 'Ключ к твоим пакам в этом браузере повреждён',
  RATE_LIMITED: `Слишком много попыток подряд — подожди до ${PACK_LIMITS.changesWindowMinutes} минут`,
  BAD_REQUEST: 'Что-то пошло не так — попробуй ещё раз',
  TOO_LARGE: 'Пак слишком большой',
  NETWORK: 'Нет связи с сервером — попробуй ещё раз',
};

/** RATE_LIMITED with the server's "try again in N seconds": say it in whole minutes. */
function rateLimitedText(retryAfter: number): string {
  const minutes = Math.max(1, Math.ceil(retryAfter / 60));
  return `Слишком много попыток подряд — попробуй через ${minutes} ${plural(minutes, ['минуту', 'минуты', 'минут'])}`;
}

/** A failed request, with a text ready to show and, for INVALID, the problems. */
export class PackRequestError extends Error {
  constructor(
    readonly code: PackApiErrorCode | 'NETWORK',
    readonly issues: PackIssue[] = [],
    retryAfter?: number,
  ) {
    super(code === 'RATE_LIMITED' && retryAfter ? rateLimitedText(retryAfter) : PACK_ERROR_TEXT[code]);
  }
}

async function request(method: string, path: string, body?: unknown): Promise<unknown> {
  const headers: Record<string, string> = {};
  const token = loadOwnerToken();
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(PACKS_API + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new PackRequestError('NETWORK');
  }
  if (res.status === 204) return null;
  const data = (await res.json().catch(() => null)) as unknown;
  if (!res.ok) {
    const error = data as PackApiError | null;
    throw new PackRequestError(error?.error ?? 'BAD_REQUEST', error?.issues, error?.retryAfter);
  }
  return data;
}

/** Your packs; without a token there are none yet (no request needed). */
export async function listPacks(): Promise<Pack[]> {
  if (!loadOwnerToken()) return [];
  return ((await request('GET', '')) as PackListResponse).packs;
}

/** Creates a pack; the first one gets a new owner token, kept in this browser. */
export async function createPack(pack: PackInput): Promise<Pack> {
  return keepToken((await request('POST', '', pack)) as PackResponse);
}

function keepToken(result: PackResponse): Pack {
  if (result.ownerToken) saveOwnerToken(result.ownerToken);
  return result.pack;
}

/** Changes one of your packs (its id stays the same). */
export async function updatePack(id: string, pack: PackInput): Promise<Pack> {
  return ((await request('PUT', `/${encodeURIComponent(id)}`, pack)) as PackResponse).pack;
}

export async function deletePack(id: string): Promise<void> {
  await request('DELETE', `/${encodeURIComponent(id)}`);
}

/** The code friends copy this pack by. */
export async function sharePack(id: string): Promise<string> {
  return ((await request('POST', `/${encodeURIComponent(id)}/share`)) as SharePackResponse).code;
}

/** The code stops working; copies already made stay. */
export async function unsharePack(id: string): Promise<void> {
  await request('DELETE', `/${encodeURIComponent(id)}/share`);
}

const sharedPath = (code: string) => `/shared/${encodeURIComponent(code.trim())}`;

export async function findSharedPack(code: string): Promise<SharedPackInfo> {
  return ((await request('GET', sharedPath(code))) as SharedPackResponse).shared;
}

/** A copy of one's own; like the first pack made, it may bring this browser its owner token. */
export async function copySharedPack(code: string): Promise<Pack> {
  return keepToken((await request('POST', sharedPath(code))) as PackResponse);
}
