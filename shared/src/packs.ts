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

/**
 * What can be wrong with a pack. Codes, not texts: the server doesn't know the player's language,
 * the site says them in words (web/src/packs/texts).
 */
export const PACK_ISSUE_CODES = [
  'EMPTY',
  'TOO_LONG',
  'ONE_LINE',
  'NO_COLON',
  'NO_HASH',
  'NO_COMMA',
  'NEED_ROLES',
  'TOO_MANY_ROLES',
  'REPEATED_ROLES',
  'WORD_WITH_ROLES',
  /** A question: more than one gap, or a gap and options at once. */
  'ONE_GAP',
  'GAP_WITH_OPTIONS',
  /** A question for everybody has no hero to name. */
  'HERO_ALONE',
  'TOO_MANY_HEROES',
  'OPTIONS_COUNT',
  'REPEATED_OPTIONS',
  'NO_BAR',
  'TOO_FEW_ITEMS',
  'TOO_MANY_ITEMS',
  'REPEATED_ITEMS',
  /** Not a pack at all, an unknown type or language, extra fields: a bug of the client, not a typo. */
  'WRONG_SHAPE',
] as const;
export type PackIssueCode = (typeof PACK_ISSUE_CODES)[number];

/** Zod carries our codes in its messages; this only makes a typo in one a compile error. */
const code = <C extends PackIssueCode>(c: C) => c;

// One line of text, trimmed. No line breaks or other control characters:
// a pack must survive export to text and import back unchanged.
const line = (max: number) =>
  z
    .string(code('WRONG_SHAPE'))
    .trim()
    .min(1, code('EMPTY'))
    .max(max, code('TOO_LONG'))
    .regex(/^[^\p{Cc}]*$/u, code('ONE_LINE'));

// In the text format "Пляж: спасатель, турист" a colon ends the item and a comma separates roles,
// and a line starting with # is a title or a category: so they can't be inside the texts.
const itemText = line(PACK_LIMITS.itemMax)
  .refine((t) => !t.includes(':'), code('NO_COLON'))
  .refine((t) => !t.startsWith('#'), code('NO_HASH'));
const category = line(PACK_LIMITS.itemMax).refine((t) => !t.includes(':'), code('NO_COLON'));
const role = line(PACK_LIMITS.itemMax).refine((t) => !t.includes(','), code('NO_COMMA'));

// Strict objects: fields nobody asked for are an error, not silently dropped.
const locationItem = z.strictObject(
  {
    text: itemText,
    roles: z
      .array(role, code('NEED_ROLES'))
      .min(PACK_LIMITS.rolesMin, code('NEED_ROLES'))
      .max(PACK_LIMITS.rolesMax, code('TOO_MANY_ROLES'))
      .refine((roles) => unique(roles), code('REPEATED_ROLES')),
    category: category.optional(),
  },
  code('WRONG_SHAPE'),
);

const wordItem = z.strictObject(
  { text: itemText, category: category.optional() },
  {
    error: (issue) =>
      issue.code === 'unrecognized_keys' && issue.keys.includes('roles')
        ? code('WORD_WITH_ROLES')
        : code('WRONG_SHAPE'),
  },
);

/** Where a joke is written, and where the name of the hero stands. */
export const GAP = '___';
export const HERO = '{hero}';

/** People write a gap of any length and the hero in their own language. */
export function tidyQuestion(text: string): string {
  return text.replace(/_{2,}/g, GAP).replace(/\{\s*(?:hero|герой|герою|героя)\s*\}/giu, HERO);
}

const countOf = (text: string, part: string) => text.split(part).length - 1;
const tidied = (max: number) =>
  z
    .string(code('WRONG_SHAPE'))
    .transform(tidyQuestion)
    .pipe(line(max).refine((t) => !t.includes('|'), code('NO_BAR')));

/** The kind of a question is seen from its text: options, a gap, or neither ("who of us…"). */
const questionItem = z
  .strictObject(
    {
      text: tidied(PACK_LIMITS.questionMax).refine((t) => !t.startsWith('#'), code('NO_HASH')),
      options: z
        .array(tidied(PACK_LIMITS.optionMax), code('OPTIONS_COUNT'))
        .min(PACK_LIMITS.optionsMin, code('OPTIONS_COUNT'))
        .max(PACK_LIMITS.optionsMax, code('OPTIONS_COUNT'))
        .refine((options) => unique(options), code('REPEATED_OPTIONS'))
        .optional(),
      category: category.optional(),
    },
    code('WRONG_SHAPE'),
  )
  .superRefine(({ text, options }, ctx) => {
    const problem = (message: PackIssueCode) => ctx.addIssue({ code: 'custom', path: ['text'], message });
    const [gaps, heroes] = [countOf(text, GAP), countOf(text, HERO)];
    if (gaps > 1) problem('ONE_GAP');
    else if (gaps > 0 && options) problem('GAP_WITH_OPTIONS');
    else if (heroes > 1) problem('TOO_MANY_HEROES');
    else if (heroes > 0 && gaps === 0 && !options) problem('HERO_ALONE');
  });

const items = <T extends z.ZodType<{ text: string }>>(item: T) =>
  z
    .array(item, code('WRONG_SHAPE'))
    .min(PACK_LIMITS.itemsMin, code('TOO_FEW_ITEMS'))
    .max(PACK_LIMITS.itemsMax, code('TOO_MANY_ITEMS'))
    .refine((list) => unique(list.map((i) => i.text)), code('REPEATED_ITEMS'));

const title = line(PACK_LIMITS.titleMax);
const lang = z.enum(PACK_LANGS, code('WRONG_SHAPE')).default('ru');

/**
 * What a client sends to create or change a pack. The type decides the items:
 * a location has 1–10 roles, a word has none, a question may have options.
 */
export const packInputSchema = z.discriminatedUnion(
  'type',
  [
    z.strictObject({ type: z.literal('locations'), title, lang, items: items(locationItem) }, code('WRONG_SHAPE')),
    z.strictObject({ type: z.literal('words'), title, lang, items: items(wordItem) }, code('WRONG_SHAPE')),
    z.strictObject({ type: z.literal('questions'), title, lang, items: items(questionItem) }, code('WRONG_SHAPE')),
  ],
  code('WRONG_SHAPE'),
);

/** Before checking (lang may be missing). */
export type PackInputDraft = z.input<typeof packInputSchema>;
/** Checked and cleaned up: texts trimmed, lang filled in. */
export type PackInput = z.output<typeof packInputSchema>;
export type LocationItem = z.output<typeof locationItem>;
export type WordItem = z.output<typeof wordItem>;
export type QuestionItem = z.output<typeof questionItem>;
export type PackItem = LocationItem | WordItem | QuestionItem;

/** What a question is played as in "Кто из нас?". */
export type QuestionKind = 'vote' | 'hero' | 'quip';
export function questionKind({ text, options }: { text: string; options?: readonly string[] }): QuestionKind {
  if (options) return 'hero';
  return text.includes(GAP) ? 'quip' : 'vote';
}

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

/** One problem with a pack: where (e.g. "items.3.roles") and what. */
export interface PackIssue {
  path: string;
  code: PackIssueCode;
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

/** Checks a pack; on failure, every problem found. */
export function checkPack(
  input: unknown,
): { ok: true; pack: PackInput } | { ok: false; issues: PackIssue[] } {
  const result = packInputSchema.safeParse(input);
  if (result.success) return { ok: true, pack: result.data };
  return {
    ok: false,
    issues: result.error.issues.map((issue) => ({ path: issue.path.join('.'), code: issue.message as PackIssueCode })),
  };
}

function unique(texts: string[]): boolean {
  return new Set(texts.map(textKey)).size === texts.length;
}
