// "Truth or nonsense": a strange but real fact with a gap. Everybody writes a lie for it, then
// looks for the truth among the lies.
import { bluffHappenings, bluffPoints, countChoices, isTruth, mayChoose, optionsOf, type Choices, type Fact, type Option } from '../bluffs.js';
import { closeWriting, entryOf, isReady, newWriting, saveDraft, sendTexts, textsSent, withoutWriter, writersOf, type Writing } from '../writing.js';
import { without, type CardModule } from './card.js';

/** The card as it is dealt: everything random about it is decided already. */
export interface FactCard extends Fact {
  type: 'truthWorld';
  id: string;
  text: string;
  /** In what form to write: "whom?". */
  hint: string;
  /** For `optionsOf`. */
  places: readonly number[];
}

export interface TruthData {
  fact: FactCard;
  /** Everybody the fact was dealt to, those who have left too: their lies stay. */
  dealtTo: readonly string[];
  /** Who is still in the room. */
  players: readonly string[];
  /** null: the lies are written. */
  writing: Writing | null;
  /** Who has written the truth instead of a lie: told to nobody but them. */
  knew: readonly string[];
  options: readonly Option[];
  choices: Choices;
  isOver: boolean;
}

export const MAX_LIE_LENGTH = 40;
const WRITING_SECONDS = 60;
const CHOOSING_SECONDS = 35;
/** With more options than this there is more to read. */
const EASY_OPTIONS = 6;
const SECONDS_FOR_ONE_MORE = 2;

const hasChosen = ({ choices }: TruthData, playerId: string) => Object.hasOwn(choices, playerId);

export const truthWorld: CardModule<FactCard, TruthData> = {
  type: 'truthWorld',
  hasHero: false,
  withoutExtras: true,
  begin: (fact, _heroId, playerIds) => ({
    fact, dealtTo: playerIds, players: playerIds, writing: newWriting(playerIds, MAX_LIE_LENGTH), knew: [], options: [], choices: {}, isOver: false,
  }),
  seconds: ({ writing, options }) =>
    writing ? WRITING_SECONDS : CHOOSING_SECONDS + Math.max(0, options.length - EASY_OPTIONS) * SECONDS_FOR_ONE_MORE,
  waitsFor: ({ writing, players }) => (writing ? writersOf(writing) : players),
  hasAnswered: (data, playerId) => (data.writing ? isReady(data.writing, playerId) : hasChosen(data, playerId)),
  cannotDoWithout: () => null,
  submit(data, playerId, answer) {
    if (data.writing) {
      const writing = sendTexts(data.writing, playerId, answer);
      if (!writing) return null;
      if (!isTruth(data.fact, textsSent(writing)[playerId]![0]!)) return { ...data, writing };
      // Lucky: they know the answer now, and have a lie to write still.
      const knew = data.knew.includes(playerId) ? data.knew : [...data.knew, playerId];
      return { ...data, knew, writing: saveDraft(data.writing, playerId, answer)! };
    }
    if (!data.players.includes(playerId) || !mayChoose(data.options, playerId, answer)) return null;
    return { ...data, choices: { ...data.choices, [playerId]: answer } };
  },
  draft(data, playerId, texts) {
    const writing = data.writing && saveDraft(data.writing, playerId, texts);
    return writing && { ...data, writing };
  },
  endStep(data) {
    if (!data.writing) return { ...data, isOver: true };
    const written = Object.entries(textsSent(closeWriting(data.writing))).map(([id, [lie]]) => [id, lie!]);
    return { ...data, writing: null, options: optionsOf(data.fact, data.dealtTo, Object.fromEntries(written), data.fact.places) };
  },
  isShown: ({ isOver }) => isOver,
  playerLeft(data, playerId) {
    const players = data.players.filter((id) => id !== playerId);
    return { ...data, players, writing: data.writing && withoutWriter(data.writing, playerId), choices: without(data.choices, playerId) };
  },
  leaders: () => [],
  score: ({ options, choices }) => bluffPoints(options, choices),
  facts({ options, choices, players }) {
    const counts = countChoices(options, choices);
    return Object.fromEntries(
      players.map((id) => {
        const own = options.findIndex(({ authors }) => authors.includes(id));
        const chosen = choices[id];
        return [id, { fooled: own === -1 ? 0 : counts[own]!, truths: chosen !== undefined && options[chosen]!.isTrue ? 1 : 0 }];
      }),
    );
  },
  happenings: ({ options, choices }, nameOf) => bluffHappenings(options, choices, nameOf),
  view({ hint }, data, playerId, revealed) {
    const { writing, options, choices, knew } = data;
    const own = playerId === null ? -1 : options.findIndex(({ authors }) => authors.includes(playerId));
    return {
      type: 'truthWorld',
      hint,
      entry: writing && entryOf(writing, playerId),
      knew: playerId !== null && knew.includes(playerId),
      options: writing ? null : options.map(({ text }) => text),
      own: own === -1 ? null : own,
      mine: (playerId !== null && hasChosen(data, playerId) ? choices[playerId] : null) ?? null,
      outcome: revealed
        ? {
            truth: options.findIndex(({ isTrue }) => isTrue),
            authors: options.map(({ authors }) => [...authors]),
            counts: countChoices(options, choices),
            choices: { ...choices },
          }
        : null,
    };
  },
};
