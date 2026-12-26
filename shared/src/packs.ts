// Packs: sets of cards for the games (locations with roles, or plain words).
// A platform thing, not only the Spy's: other games will use the same packs.
// One schema for both sides: the web client checks for convenience, the server checks for real.
import { z } from 'zod';
import { PACK_LANGS, PACK_LIMITS } from './packLimits.js';

// By default zod speeds itself up by building functions from strings. The site's Content-Security-Policy
// forbids that (server/src/securityHeaders.ts), and even zod's harmless check whether it may would be
// reported as a violation. Must come before the schemas below; packs are small, the speed is not missed.
z.config({ jitless: true });

/**
 * The key two texts are compared by: case, extra spaces and ё/е don't make them different.
 * "Пляж" and " пляж " are the same item; so are "Ёлка" and "елка".
 */
export function textKey(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLocaleLowerCase('ru').replace(/ё/g, 'е');
}

// One line of text, trimmed. No line breaks or other control characters:
// a pack must survive export to text and import back unchanged.
const line = (max: number, what: string) =>
  z
    .string()
    .trim()
    .min(1, `${what}: пусто`)
    .max(max, `${what}: не длиннее ${max} символов`)
    .regex(/^[^\p{Cc}]*$/u, `${what}: без переносов строк`);

// In the text format "Пляж: спасатель, турист" a colon ends the item and a comma separates roles,
// and a line starting with # is a title or a category: so they can't be inside the texts.
const itemText = line(PACK_LIMITS.itemMax, 'Элемент')
  .refine((t) => !t.includes(':'), 'Элемент: без двоеточия')
  .refine((t) => !t.startsWith('#'), 'Элемент: не может начинаться с #');
const category = line(PACK_LIMITS.itemMax, 'Категория').refine((t) => !t.includes(':'), 'Категория: без двоеточия');
const role = line(PACK_LIMITS.itemMax, 'Роль').refine((t) => !t.includes(','), 'Роль: без запятой');

/** Fields nobody asked for are an error, not silently dropped: they mean a client bug. */
const noExtraFields = {
  error: (issue: z.core.$ZodRawIssue) =>
    issue.code === 'unrecognized_keys' ? `Лишние поля: ${issue.keys.join(', ')}` : undefined,
};

const locationItem = z.strictObject({
  text: itemText,
  roles: z
    .array(role, 'У локации нужны роли: «Место: роль, роль»')
    .min(PACK_LIMITS.rolesMin, `Нужна хотя бы ${PACK_LIMITS.rolesMin} роль`)
    .max(PACK_LIMITS.rolesMax, `Ролей — не больше ${PACK_LIMITS.rolesMax}`)
    .refine((roles) => unique(roles), 'Роли не должны повторяться'),
  category: category.optional(),
}, noExtraFields);

const wordItem = z.strictObject(
  {
    text: itemText,
    category: category.optional(),
  },
  {
    error: (issue) =>
      issue.code === 'unrecognized_keys'
        ? issue.keys.includes('roles')
          ? 'У слов нет ролей (роли бывают только в паке локаций)'
          : `Лишние поля: ${issue.keys.join(', ')}`
        : undefined,
  },
);

const items = <T extends z.ZodType<{ text: string }>>(item: T) =>
  z
    .array(item, 'Нужен список элементов')
    .min(PACK_LIMITS.itemsMin, `Элементов — хотя бы ${PACK_LIMITS.itemsMin}`)
    .max(PACK_LIMITS.itemsMax, `Элементов — не больше ${PACK_LIMITS.itemsMax}`)
    .refine((list) => unique(list.map((i) => i.text)), 'Элементы не должны повторяться');

const title = line(PACK_LIMITS.titleMax, 'Название');
const lang = z.enum(PACK_LANGS, `Язык: ${PACK_LANGS.join(', ')}`).default('ru');

/**
 * What a client sends to create or change a pack. The type decides the items:
 * a location has 1–10 roles, a word has none.
 */
export const packInputSchema = z.discriminatedUnion(
  'type',
  [
    z.strictObject({ type: z.literal('locations'), title, lang, items: items(locationItem) }, noExtraFields),
    z.strictObject({ type: z.literal('words'), title, lang, items: items(wordItem) }, noExtraFields),
  ],
  {
    error: (issue) =>
      typeof issue.input === 'object' && issue.input !== null ? 'Тип пака: locations или words' : 'Это не пак',
  },
);

/** Before checking (lang may be missing). */
export type PackInputDraft = z.input<typeof packInputSchema>;
/** Checked and cleaned up: texts trimmed, lang filled in. */
export type PackInput = z.output<typeof packInputSchema>;
export type LocationItem = z.output<typeof locationItem>;
export type WordItem = z.output<typeof wordItem>;
export type PackItem = LocationItem | WordItem;

/**
 * A pack as the games and its owner see it: built-in (content/packs, read-only) or a player's own
 * (in the database). The owner's token hash never leaves the server.
 */
export type Pack = PackInput & {
  /** Built-in: the file name ("city"); a player's own: a random UUID. */
  id: string;
  builtIn: boolean;
  /** ISO time; null for built-in packs. */
  createdAt: string | null;
  updatedAt: string | null;
  /** The code friends can copy this pack by; only its owner sees it here. Missing: not shared. */
  shareCode?: string;
};

/** One problem with a pack, ready to show: where (e.g. "items.3.roles") and what. */
export interface PackIssue {
  path: string;
  message: string;
}

// ---- HTTP API: /api/packs (server/src/packs/http.ts) ----
// The owner is whoever holds the secret token (header "Authorization: Bearer <token>").
// The first pack created without a token gets a new one: keep it, it is the only key.

export type PackApiErrorCode =
  | 'INVALID' // the schema said no: see `issues`
  | 'TOO_MANY_PACKS'
  | 'NOT_FOUND' // no such pack, or not yours (the API doesn't tell which)
  | 'UNAUTHORIZED' // no token, or not one the server could have issued
  | 'RATE_LIMITED'
  | 'BAD_REQUEST' // not JSON, or not a JSON body
  | 'TOO_LARGE';

export interface PackApiError {
  error: PackApiErrorCode;
  issues?: PackIssue[];
  /** RATE_LIMITED: seconds until changes are allowed again (also in the Retry-After header). */
  retryAfter?: number;
}

/** GET /api/packs */
export interface PackListResponse {
  packs: Pack[];
}

/** POST /api/packs, PUT /api/packs/:id, GET /api/packs/:id */
export interface PackResponse {
  pack: Pack;
  /** Only when the server has just issued a token (a first pack created without one). */
  ownerToken?: string;
}

/** POST /api/packs/:id/share */
export interface SharePackResponse {
  code: string;
}

/** What a code shows before copying: which pack it is, not what is in it. */
export interface SharedPackInfo {
  title: string;
  type: PackInput['type'];
  itemCount: number;
}

/** GET /api/packs/shared/:code; POST to the same address copies the pack (→ PackResponse). */
export interface SharedPackResponse {
  shared: SharedPackInfo;
}

/** Checks a pack; on failure, every problem found, in Russian. */
export function checkPack(
  input: unknown,
): { ok: true; pack: PackInput } | { ok: false; issues: PackIssue[] } {
  const result = packInputSchema.safeParse(input);
  if (result.success) return { ok: true, pack: result.data };
  return {
    ok: false,
    issues: result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
  };
}

function unique(texts: string[]): boolean {
  return new Set(texts.map(textKey)).size === texts.length;
}
