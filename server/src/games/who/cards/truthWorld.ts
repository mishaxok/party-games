// "Truth or nonsense": a strange but real fact with a gap. Everybody writes a lie for it, then
// looks for the truth among the lies.
import {
  bluffHappenings, bluffPoints, chosenOf, countChoices, isTruth, mayChoose, optionsOf, truthOf, type Choices, type Fact, type Option,
} from '../bluffs.js';
import { closeWriting, entryOf, isReady, newWriting, saveDraft, sendTexts, textsSent, withoutWriter, writersOf, type Writing } from '../writing.js';
import { without, type CardModule } from './card.js';

/** A fact as it is dealt: everything random about it is decided already. */
export interface DealtFact extends Fact {
  id: string;
  text: string;
  /** In what form to write: "whom?". */
  hint: string;
  source: string;
  /** What it is about, as the players read it. */
  topic: string;
  /** For `optionsOf`. */
  places: readonly number[];
}

/** One fact, or one for each topic to choose from: then the card has a hero, who chooses. In random order. */
export interface FactCard {
  type: 'truthWorld';
  id: string;
  facts: readonly DealtFact[];
}

export interface TruthData {
  facts: readonly DealtFact[];
  chooserId: string | null;
  /** The number of the topic. */
  chosen: number | null;
  /** null: the topic is not chosen yet. */
  fact: DealtFact | null;
  /** Everybody the fact was dealt to, those who have left too: their lies stay. */
  dealtTo: readonly string[];
  /** Who is still in the room. */
  players: readonly string[];
  /** null: the lies are written, or not yet. */
  writing: Writing | null;
  /** Who has written the truth instead of a lie: told to nobody but them. */
  knew: readonly string[];
  options: readonly Option[];
  choices: Choices;
  isOver: boolean;
}

export const MAX_LIE_LENGTH = 40;
const TOPIC_SECONDS = 10;
export const WRITING_SECONDS = 60;
const CHOOSING_SECONDS = 35;
/** With more options than this there is more to read. */
const EASY_OPTIONS = 6;
const SECONDS_FOR_ONE_MORE = 2;
export const choosingSeconds = (options: number) => CHOOSING_SECONDS + Math.max(0, options - EASY_OPTIONS) * SECONDS_FOR_ONE_MORE;

const hasChosen = ({ choices }: TruthData, playerId: string) => Object.hasOwn(choices, playerId);

const withFact = (data: TruthData, fact: DealtFact): TruthData => ({ ...data, fact, writing: newWriting(data.players, MAX_LIE_LENGTH) });

export const truthWorld: CardModule<FactCard, TruthData> = {
  type: 'truthWorld',
  hasHero: false,
  withoutJokers: true,
  maySwap: () => false,
  begin({ facts }, chooserId, playerIds) {
    const data: TruthData = {
      facts, chooserId, chosen: null, fact: null, dealtTo: playerIds, players: playerIds, writing: null, knew: [], options: [], choices: {}, isOver: false,
    };
    return chooserId === null ? withFact(data, facts[0]!) : data;
  },
  shownIds: ({ fact }) => (fact ? [fact.id] : []),
  seconds({ fact, writing, options }) {
    if (!fact) return TOPIC_SECONDS;
    return writing ? WRITING_SECONDS : choosingSeconds(options.length);
  },
  waitsFor({ fact, chooserId, writing, players }) {
    if (!fact) return players.filter((id) => id === chooserId);
    return writing ? writersOf(writing) : players;
  },
  hasAnswered(data, playerId) {
    if (!data.fact) return data.chosen !== null && playerId === data.chooserId;
    return data.writing ? isReady(data.writing, playerId) : hasChosen(data, playerId);
  },
  cannotDoWithout: () => null,
  submit(data, playerId, answer) {
    const { fact, facts, chooserId, writing: before } = data;
    if (!fact) {
      if (playerId !== chooserId || typeof answer !== 'number' || !facts[answer]) return null;
      return { ...data, chosen: answer };
    }
    if (before) {
      const writing = sendTexts(before, playerId, answer);
      if (!writing) return null;
      if (!isTruth(fact, textsSent(writing)[playerId]![0]!)) return { ...data, writing };
      // Lucky: they know the answer now, and have a lie to write still.
      const knew = data.knew.includes(playerId) ? data.knew : [...data.knew, playerId];
      return { ...data, knew, writing: saveDraft(before, playerId, answer)! };
    }
    if (!data.players.includes(playerId) || !mayChoose(data.options, playerId, answer)) return null;
    return { ...data, choices: { ...data.choices, [playerId]: answer } };
  },
  draft(data, playerId, texts) {
    const writing = data.writing && saveDraft(data.writing, playerId, texts);
    return writing && { ...data, writing };
  },
  endStep(data) {
    // The facts are in random order: the first one is as good as any if nobody has chosen.
    if (!data.fact) return withFact(data, data.facts[data.chosen ?? 0]!);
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
  view(_card, data, playerId, revealed) {
    const { fact, facts, chooserId, writing, options, choices, knew } = data;
    const own = playerId === null ? -1 : options.findIndex(({ authors }) => authors.includes(playerId));
    return {
      type: 'truthWorld',
      text: fact?.text ?? '',
      hint: fact?.hint ?? '',
      topic: !fact && chooserId !== null ? { chooserId, options: facts.map(({ topic }) => topic) } : null,
      entry: writing && entryOf(writing, playerId),
      knew: playerId !== null && knew.includes(playerId),
      options: writing || !fact ? null : options.map(({ text }) => text),
      own: own === -1 ? null : own,
      mine: (playerId !== null && hasChosen(data, playerId) ? choices[playerId] : null) ?? null,
      outcome: revealed && fact
        ? { truth: truthOf(options), source: fact.source, authors: options.map(({ authors }) => [...authors]), ...chosenOf(options, choices) }
        : null,
    };
  },
};
