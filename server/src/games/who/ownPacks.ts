// The hosts' own packs of questions: copies of them live in the room, and the chosen ones are played
// before the game's own questions. Pure; that a pack is really the host's is the socket's to check.
import { createHash } from 'node:crypto';
import { MAX_WHO_PACKS, questionKind, textKey, type Pack, type PackLang, type QuestionItem, type SettingsErrorCode, type WhoSettings } from '@party/shared';
import type { SlotResult } from '../../core/game.js';
import type { PlannedCard, Questions } from './plan.js';
import { questionsIn, restoreSettings } from './settings.js';
import { newWhoSlot, type WhoMemory, type WhoSlot } from './state.js';

export interface OwnPack {
  id: string;
  title: string;
  cards: readonly PlannedCard[];
}

/**
 * The same question of a changed pack is still the same card: the room has seen it. A hash, because
 * a company keeps the ids: the question must not stay in the database after its pack is deleted.
 */
const cardId = (packId: string, text: string) => `${packId}/${createHash('sha256').update(textKey(text)).digest('base64url').slice(0, 16)}`;

function toCard(packId: string, item: QuestionItem): PlannedCard {
  // No level: whoever has written it answers for it.
  const card = { id: cardId(packId, item.text), level: 0, text: item.text } as const;
  const kind = questionKind(item);
  if (kind !== 'hero') return { ...card, type: kind };
  const options = item.options!;
  const isPictures = options.every((option) => !/[\p{L}\p{N}]/u.test(option));
  return { ...card, type: 'hero', options, ...(isPictures ? { optionsKind: 'emoji' as const } : {}) };
}

/** null: a pack of another game. */
export function toOwnPack(pack: Pack): OwnPack | null {
  if (pack.type !== 'questions') return null;
  return { id: pack.id, title: pack.title, cards: pack.items.map((item) => toCard(pack.id, item)) };
}

/** Host only, in the lobby: brings a copy of the pack and chooses it. A pack that is here already is taken anew. */
export function addOwnPack(slot: WhoSlot, pack: Pack): SlotResult<WhoSlot, SettingsErrorCode> {
  if (slot.state?.phase === 'playing') return { ok: false, error: 'GAME_IN_PROGRESS' };
  const own = toOwnPack(pack);
  if (!own) return { ok: false, error: 'PACK_NOT_FOUND' };
  const { settings, memory } = slot;
  const isHere = memory.packs.some(({ id }) => id === own.id);
  if (!isHere && memory.packs.length >= MAX_WHO_PACKS) return { ok: false, error: 'TOO_MANY_PACKS' };
  const packs = isHere ? memory.packs.map((old) => (old.id === own.id ? own : old)) : [...memory.packs, own];
  const packIds = settings.packIds.includes(own.id) ? settings.packIds : [...settings.packIds, own.id];
  return { ok: true, slot: { ...slot, settings: { ...settings, packIds }, memory: { ...memory, packs } } };
}

/** A company's room opening again: of the chosen packs only the owner's come back, as they are now. */
export function restoreSlot(saved: unknown, ownerPacks: readonly Pack[], kept: unknown = null, lang: PackLang = 'ru'): WhoSlot {
  const settings: WhoSettings = restoreSettings(saved, questionsIn(lang));
  const byId = new Map(ownerPacks.map((pack) => [pack.id, pack]));
  const packs = settings.packIds.flatMap((id) => {
    const pack = byId.get(id);
    return (pack && toOwnPack(pack)) ?? [];
  }).slice(0, MAX_WHO_PACKS);
  const slot = newWhoSlot({ ...settings, packIds: packs.map(({ id }) => id) }, packs);
  const { seenCards, seenStops } = (typeof kept === 'object' && kept !== null ? kept : {}) as Record<string, unknown>;
  return { ...slot, memory: { ...slot.memory, seenCards: idsIn(seenCards), seenStops: idsIn(seenStops) } };
}

/** More than all the game's own questions; only packs that change all the time get there. */
const MAX_KEPT_IDS = 1500;

/** The most recent ones, whatever has been saved. */
const idsIn = (saved: unknown): string[] =>
  Array.isArray(saved) ? saved.filter((id) => typeof id === 'string').slice(-MAX_KEPT_IDS) : [];

/** What a company remembers of its room: the ids of what it has seen. */
export const toKeep = ({ seenCards, seenStops }: WhoMemory) => ({
  seenCards: seenCards.slice(-MAX_KEPT_IDS),
  seenStops: seenStops.slice(-MAX_KEPT_IDS),
});

/** The content as this room plays it. The same question in two packs comes once. */
export function withOwnCards<Content extends Questions>(content: Content, { settings, memory }: WhoSlot): Content {
  if (settings.packIds.length === 0) return content;
  const seen = new Set<string>();
  const own = memory.packs.filter(({ id }) => settings.packIds.includes(id)).flatMap(({ cards }) => cards).filter(({ text }) => {
    const key = textKey(text);
    return !seen.has(key) && seen.add(key);
  });
  return { ...content, own };
}
