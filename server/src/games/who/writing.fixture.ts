// A card where everybody writes two texts, in the place of the votes: the first real one comes later,
// but drafts are the trip's and have to work before it.
import type { WhoTextEntry } from '@party/shared';
import { CARD_MODULES } from './cards/index.js';
import type { CardModule, CardView } from './cards/card.js';
import { closeWriting, entryOf, isReady, newWriting, saveDraft, sendTexts, textsSent, withoutWriter, writersOf, type Writing } from './writing.js';

export const MAX_LENGTH = 40;
export interface WritingView {
  entry: WhoTextEntry | null;
  texts: Record<string, readonly string[]> | null;
}

const writingCard: CardModule<any, Writing> = {
  type: 'vote',
  hasHero: false,
  begin: (_card, _hero, playerIds) => newWriting(playerIds, MAX_LENGTH, 2),
  seconds: () => 60,
  waitsFor: writersOf,
  hasAnswered: isReady,
  cannotDoWithout: () => null,
  submit: sendTexts,
  draft: saveDraft,
  endStep: closeWriting,
  playerLeft: withoutWriter,
  leaders: () => [],
  score: (data) => Object.fromEntries(Object.keys(textsSent(data)).map((id) => [id, 100])),
  facts: () => ({}),
  happenings: () => [],
  view(_card, data, playerId, revealed) {
    const own: WritingView = { entry: entryOf(data, playerId), texts: revealed ? textsSent(data) : null };
    return { type: 'vote', candidates: [], mine: null, counts: null, votes: null, ...own } as CardView;
  },
};

/** A made-up card comes instead of the votes, until the returned function is called. */
export function playInstead(card: CardModule<any, any>): () => void {
  const { vote } = CARD_MODULES;
  CARD_MODULES.vote = card;
  return () => void (CARD_MODULES.vote = vote);
}

export const playWriting = (): (() => void) => playInstead(writingCard);
