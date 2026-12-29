// "Telepathy", for two: both write the first thing that comes to mind, and it has to be the same.
import { isSameAnswer } from '../text.js';
import { closeWriting, entryOf, isReady, newWriting, saveDraft, sendTexts, textsSent, withoutWriter, writersOf, type Writing } from '../writing.js';
import type { CardModule } from './card.js';

/** The topic, as it is in the content. */
export interface SyncCard {
  type: 'sync';
  id: string;
  text: string;
}

export interface SyncData {
  writing: Writing;
  /** Who says that both have written the same in other words. */
  same: readonly string[];
}

const SECONDS = 20;
export const MAX_SYNC_LENGTH = 40;

const answersOf = ({ writing }: SyncData): Record<string, string> => Object.fromEntries(Object.entries(textsSent(writing)).map(([id, [text]]) => [id, text!]));

/** The same words, or a typo away. */
function areSame(data: SyncData): boolean {
  const [one, two] = Object.values(answersOf(data));
  return one !== undefined && two !== undefined && isSameAnswer(one, two);
}

export const sync: CardModule<SyncCard, SyncData> = {
  type: 'sync',
  hasHero: false,
  withoutJokers: true,
  maySwap: () => false,
  begin: (_card, _heroId, playerIds) => ({ writing: newWriting(playerIds, MAX_SYNC_LENGTH), same: [] }),
  seconds: () => SECONDS,
  waitsFor: ({ writing }) => writersOf(writing),
  hasAnswered: ({ writing }, playerId) => isReady(writing, playerId),
  cannotDoWithout: () => null,
  submit(data, playerId, answer) {
    const writing = sendTexts(data.writing, playerId, answer);
    return writing && { ...data, writing };
  },
  draft(data, playerId, texts) {
    const writing = saveDraft(data.writing, playerId, texts);
    return writing && { ...data, writing };
  },
  endStep: (data) => ({ ...data, writing: closeWriting(data.writing) }),
  playerLeft: (data, playerId) => ({ ...data, writing: withoutWriter(data.writing, playerId) }),
  leaders: () => [],
  // The two play together: matches are counted, not points.
  score: () => ({}),
  facts: () => ({}),
  happenings: () => [],
  matched: (data) => areSame(data) || data.same.length === 2,
  sayIsSame(data, playerId) {
    const answers = answersOf(data);
    if (areSame(data) || Object.keys(answers).length < 2 || !Object.hasOwn(answers, playerId)) return null;
    return data.same.includes(playerId) ? data : { ...data, same: [...data.same, playerId] };
  },
  view: (_card, data, playerId, revealed) => ({
    type: 'sync',
    entry: revealed ? null : entryOf(data.writing, playerId),
    outcome: revealed ? { answers: answersOf(data), same: [...data.same] } : null,
  }),
};
