// Pack constants without the schema: cheap to import anywhere. The schema (packs.ts) pulls in
// zod, which the web client only loads with the pack screens; a lobby needs just these.

export const PACK_LIMITS = {
  titleMax: 50,
  /** An item: a location or a word. Categories and roles have the same limit. */
  itemMax: 40,
  rolesMin: 1,
  rolesMax: 10,
  itemsMin: 5,
  itemsMax: 200,
  packsPerOwner: 50,
  /** Creating, changing and deleting packs from one IP address: this many per window. */
  changesPerIp: 30,
  changesWindowMinutes: 10,
} as const;

export const PACK_TYPES = ['locations', 'words'] as const;
export type PackType = (typeof PACK_TYPES)[number];

export const PACK_LANGS = ['ru', 'uk', 'en'] as const;
export type PackLang = (typeof PACK_LANGS)[number];

/** Base path of the packs HTTP API (server/src/packs/http.ts). */
export const PACKS_API = '/api/packs';
