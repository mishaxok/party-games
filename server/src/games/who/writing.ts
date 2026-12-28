// A step where players write: what each has sent, and what is typed but not sent yet (the draft).
// A card keeps it in its data. Secret: a player may see only their own (`entryOf`).
import type { WhoTextEntry } from '@party/shared';
import { cleanText } from './text.js';

interface Entry {
  sent: readonly string[] | null;
  /** Newer than `sent`; null: nothing has been typed since. */
  draft: readonly string[] | null;
}

export interface Writing {
  /** How many texts each player writes, and how long each may be. */
  fields: number;
  maxLength: number;
  /** By player: everybody who is to write. */
  entries: Readonly<Record<string, Entry>>;
}

export function newWriting(playerIds: readonly string[], maxLength: number, fields = 1): Writing {
  return { fields, maxLength, entries: Object.fromEntries(playerIds.map((id) => [id, { sent: null, draft: null }])) };
}

export const writersOf = ({ entries }: Writing): string[] => Object.keys(entries);

/** Has sent everything and is not changing it. */
export function isReady({ entries }: Writing, playerId: string): boolean {
  const entry = Object.hasOwn(entries, playerId) ? entries[playerId]! : null;
  return entry !== null && entry.sent !== null && entry.draft === null;
}

/** `texts` is as the phone sent it: anything. */
function textsOf({ fields, maxLength }: Writing, texts: unknown): string[] | null {
  if (!Array.isArray(texts) || texts.length !== fields) return null;
  const clean = texts.map((text) => cleanText(text, maxLength));
  return clean.every((text) => text !== null) ? clean : null;
}

function withEntry(writing: Writing, playerId: string, entry: Entry): Writing {
  return { ...writing, entries: { ...writing.entries, [playerId]: entry } };
}

/** What is typed so far, maybe nothing. Whoever has sent their texts is changing them now. null: it can't be that. */
export function saveDraft(writing: Writing, playerId: string, texts: unknown): Writing | null {
  const draft = textsOf(writing, texts);
  if (!draft || !Object.hasOwn(writing.entries, playerId)) return null;
  return withEntry(writing, playerId, { ...writing.entries[playerId]!, draft });
}

/** "Ready": every text must have something in it. */
export function sendTexts(writing: Writing, playerId: string, texts: unknown): Writing | null {
  const sent = textsOf(writing, texts);
  if (!sent || sent.includes('') || !Object.hasOwn(writing.entries, playerId)) return null;
  return withEntry(writing, playerId, { sent, draft: null });
}

/** The time is over: drafts count as sent. What was erased and not written anew stays as it was sent. */
export function closeWriting(writing: Writing): Writing {
  const entries = Object.entries(writing.entries).map(([id, { sent, draft }]): [string, Entry] => {
    const last = Array.from({ length: writing.fields }, (_, i) => draft?.[i] || sent?.[i] || '');
    return [id, { sent: last.some((text) => text !== '') ? last : null, draft: null }];
  });
  return { ...writing, entries: Object.fromEntries(entries) };
}

/** Player id -> what they have sent; after `closeWriting` some of the texts may be ''. */
export function textsSent({ entries }: Writing): Record<string, readonly string[]> {
  return Object.fromEntries(Object.entries(entries).flatMap(([id, { sent }]) => (sent ? [[id, sent]] : [])));
}

export function withoutWriter(writing: Writing, playerId: string): Writing {
  return { ...writing, entries: Object.fromEntries(Object.entries(writing.entries).filter(([id]) => id !== playerId)) };
}

/** For this player's own phone, to go on after a reload; null: they are not writing here. */
export function entryOf(writing: Writing, playerId: string | null): WhoTextEntry | null {
  if (playerId === null || !Object.hasOwn(writing.entries, playerId)) return null;
  const { sent, draft } = writing.entries[playerId]!;
  const texts = [...(draft ?? sent ?? Array.from({ length: writing.fields }, () => ''))];
  return { texts, ready: isReady(writing, playerId), maxLength: writing.maxLength };
}
