// Pack constants without the schema: cheap to import anywhere. The schema (packs.ts) pulls in
// zod, which the web client only loads with the pack screens; a lobby needs just these.

export const PACK_LIMITS = {
  titleMax: 50,
  /** An item: a location or a word. Categories and roles have the same limit. */
  itemMax: 40,
  /** A question for "Кто из нас?" and an option of it: as the built-in ones. */
  questionMax: 120,
  optionMax: 45,
  optionsMin: 2,
  optionsMax: 4,
  rolesMin: 1,
  rolesMax: 10,
  itemsMin: 5,
  itemsMax: 200,
  packsPerOwner: 50,
  /** Creating, changing and deleting packs from one IP address: this many per window. */
  changesPerIp: 30,
  changesWindowMinutes: 10,
  /** New packs from one IP address per day: they stay in the database. */
  newPacksPerDay: 100,
  /** Wrong pack codes from one IP address per window: enough for typos, not for guessing codes. */
  wrongCodesPerIp: 20,
} as const;

/** A shared pack's code: letters, like a room's. */
export const PACK_CODE_LENGTH = 4;

export const PACK_TYPES = ['locations', 'words', 'questions'] as const;
export type PackType = (typeof PACK_TYPES)[number];

export const PACK_LANGS = ['ru', 'uk', 'en'] as const;
export type PackLang = (typeof PACK_LANGS)[number];

/** The packs "Spy" plays with; the questions are for "Кто из нас?". */
export const SPY_PACK_TYPES = ['locations', 'words'] as const satisfies readonly PackType[];

/** Headings the built-in packs are listed under in a lobby, in this order. */
export const PACK_GROUPS = ['everyday', 'world', 'culture', 'games', 'faraway'] as const;
export type PackGroup = (typeof PACK_GROUPS)[number];

/** Base path of the packs HTTP API (server/src/packs/http.ts). */
export const PACKS_API = '/api/packs';
