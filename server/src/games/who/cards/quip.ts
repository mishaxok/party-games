// "The funniest of all": everybody finishes a joke, two get the same task without knowing it; then
// the battles, one after another: the votes and who wrote what.
import { battleOf, type Task } from '../battles.js';
import { closeWriting, entryOf, isReady, newWriting, saveDraft, sendTexts, textsSent, withoutWriter, writersOf, type Writing } from '../writing.js';
import { battleHappenings, battlePart, battlesBefore, battleScore, factsOfBattle, hasVoted, nextBattle, openBattle, voteIn, withoutPlayer, type Battles } from './battleSteps.js';
import type { CardModule } from './card.js';

/** How much everybody writes, how long they have for it, and how long the others have to vote. */
const FORMATS = {
  /** On a trip: one joke. */
  single: { fields: 1, writing: 60, voting: 20 },
  /** A round of the evening of jokes: two tasks, a joke for each. */
  double: { fields: 2, writing: 80, voting: 20 },
  /** Its final: one task, three answers. */
  triple: { fields: 3, writing: 100, voting: 30 },
} as const;
export type QuipFormat = keyof typeof FORMATS;

/** The card as it is dealt: a task for every battle, the names are in the texts already. */
export interface QuipCard {
  type: 'quip';
  format: QuipFormat;
  /** Of its first task. */
  id: string;
  /** Of all the tasks. */
  ids: readonly string[];
  tasks: readonly Task[];
}

export interface QuipData extends Battles {
  format: QuipFormat;
  tasks: readonly Task[];
  /** null: the jokes are written, the battles go on. */
  writing: Writing | null;
}

export const MAX_QUIP_LENGTH = 60;

const tasksOf = ({ tasks }: Pick<QuipData, 'tasks'>, playerId: string | null) => tasks.filter(({ authors }) => playerId !== null && authors.includes(playerId));

/** Three answers are one joke of three lines (a player can't write a line break); else a text for each task. */
function jokeFor(data: QuipData, task: Task, playerId: string, texts: readonly string[]): string {
  if (data.format === 'triple') return texts.filter((text) => text !== '').join('\n');
  return texts[tasksOf(data, playerId).indexOf(task)] ?? '';
}

export const quip: CardModule<QuipCard, QuipData> = {
  type: 'quip',
  hasHero: false,
  withoutJokers: true,
  maySwap: () => false,
  begin: ({ format, tasks }, _heroId, playerIds) => ({
    format, tasks, writing: newWriting(playerIds, MAX_QUIP_LENGTH, FORMATS[format].fields), ...battlesBefore(playerIds),
  }),
  seconds: ({ format, writing }) => (writing ? FORMATS[format].writing : FORMATS[format].voting),
  waitsFor: ({ writing, voters }) => (writing ? writersOf(writing) : voters),
  hasAnswered: (data, playerId) => (data.writing ? isReady(data.writing, playerId) : hasVoted(data, playerId)),
  cannotDoWithout: () => null,
  submit(data, playerId, answer) {
    if (data.writing) {
      const writing = sendTexts(data.writing, playerId, answer);
      return writing && { ...data, writing };
    }
    return voteIn(data, playerId, answer);
  },
  draft(data, playerId, texts) {
    const writing = data.writing && saveDraft(data.writing, playerId, texts);
    return writing && { ...data, writing };
  },
  endStep(data) {
    if (!data.writing) return { ...data, isOver: true };
    const written = Object.entries(textsSent(closeWriting(data.writing)));
    const battles = data.tasks.flatMap((task) => {
      const jokes = written.map(([id, texts]) => [id, jokeFor(data, task, id, texts)]);
      return battleOf(task, Object.fromEntries(jokes)) ?? [];
    });
    return openBattle({ ...data, writing: null, battles }, 0);
  },
  isShown: ({ isOver }) => isOver,
  goOn: nextBattle,
  playerLeft: (data, playerId) => ({ ...withoutPlayer(data, playerId), writing: data.writing && withoutWriter(data.writing, playerId) }),
  leaders: () => [],
  score: battleScore,
  facts(data) {
    const battle = data.battles[data.at];
    const facts = factsOfBattle(data);
    if (!battle) return facts;
    return Object.fromEntries(battle.jokes.map(({ authorId, text }) => {
      const lines = text.split('\n');
      return [authorId, { ...facts[authorId], texts: lines.length, letters: lines.join('').length }];
    }));
  },
  happenings: battleHappenings,
  view(_card, data, playerId, revealed) {
    const { writing } = data;
    if (writing) {
      const own = tasksOf(data, playerId).map(({ text }) => text);
      const isOne = own.length === 1;
      return { type: 'quip', text: isOne ? own[0]! : '', ownTasks: isOne ? null : own, entry: entryOf(writing, playerId), battle: null, mine: null };
    }
    return { type: 'quip', ownTasks: null, entry: null, ...battlePart(data, playerId, revealed) };
  },
};
