// Which stops and cards a trip is made of, and whose turn it is to be the hero. Pure: chance comes in `random`.
import { WHO_PASSES, ADULT_LEVEL, CAMERA_CARDS, cameraStops, chosenSpecialCards, EVENING_ROUNDS, stopsNeeded, WHO_STOPS, type WhoFinal, type WhoLength, type WhoLevel, type WhoSettings } from '@party/shared';
import { shuffle } from '../../random.js';
import type { AboutUsCard } from './cards/aboutUs.js';
import type { Stop, StopCard, WhoContent, WorldFact } from './content.js';
import { inCircle, pairUp } from './battles.js';
import type { ContextCard } from './cards/context.js';
import type { DoodleCard } from './cards/doodle.js';
import type { MimicCard } from './cards/mimic.js';
import type { PassCard } from './cards/passItOn.js';
import type { QuipCard } from './cards/quip.js';
import type { RemixCard } from './cards/remix.js';
import type { FinalCard } from './cards/twoTruths.js';
import type { HeroTruthCard } from './cards/truthHero.js';
import type { DealtFact, FactCard } from './cards/truthWorld.js';
import type { SyncCard } from './cards/sync.js';
import type { WarpCard } from './cards/warp.js';
import type { WhoseCard } from './cards/whose.js';
import { optionsAtMost } from './bluffs.js';
import type { PlannedStop, WhoMemory } from './state.js';

type Random = () => number;

/** The cards this version can play. */
export type TripCardType = 'vote' | 'hero' | 'quip' | 'truthHero' | 'truthWorld' | 'twoTruths' | 'aboutUs' | 'whose' | 'sync' | 'remix' | 'context' | 'mimic' | 'doodle' | 'warp' | 'passItOn';
/** As it is in the content, at the stops. */
export type PlannedCard = Extract<StopCard, { type: TripCardType }>;
/** As it is played: the jokes come several at once, each with its authors; the facts belong to no stop. */
export type TripCard = Exclude<PlannedCard, { type: 'quip' | 'truthHero' | 'whose' }> | QuipCard | HeroTruthCard | FactCard | FinalCard | AboutUsCard | WhoseCard | SyncCard | RemixCard | ContextCard | MimicCard | DoodleCard | WarpCard | PassCard;

/** Where the questions of the stops come from; `own`: those of the hosts' packs, which come first. */
export type Questions = Pick<WhoContent, 'stops'> & { own?: readonly PlannedCard[] };

/** Before the special card. HEROES_PER_STOP in shared counts the heroes of this list. */
const CARDS_OF_A_STOP: readonly TripCardType[] = ['vote', 'vote', 'hero', 'hero'];
/** …and if the stop has none. */
const CARDS_OF_A_PLAIN_STOP: readonly TripCardType[] = ['vote', 'vote', 'vote', 'hero', 'hero'];
/** "In sync", after the cards of a plain stop, where each of the two is the hero once. */
const TOPICS_OF_A_SYNC_STOP = 2;
const PLAYABLE: readonly string[] = ['vote', 'hero', 'quip', 'truthHero', 'whose'] satisfies TripCardType[];

/** An evening of lies: its rounds and its final. */
const FACTS_OF_ROUNDS = [3, 3, 1] as const;
const TOPICS_TO_CHOOSE = 4;

/** With friends: this part of the cards is for friends, the rest would do with parents as well. */
const FRIENDS_SHARE = 0.7;

/** The stops 18+ is chosen for: this many of them, if the themes allow. */
const adultStops = (stops: number): number => (stops <= WHO_STOPS.short ? 1 : 2);

export function allowedStops({ stops }: Pick<WhoContent, 'stops'>, { level, themes }: Pick<WhoSettings, 'level' | 'themes'>): Stop[] {
  return stops.filter((stop) => stop.level <= level && themes.includes(stop.theme));
}

export function cardById({ stops, own = [] }: Questions, id: string): PlannedCard {
  const ownCard = own.find((card) => card.id === id);
  if (ownCard) return ownCard;
  for (const stop of stops) {
    const card = stop.cards.find((c) => c.id === id);
    if (card && isTripCard(card)) return card;
  }
  throw new Error(`No card "${id}"`);
}

const isTripCard = (card: StopCard): card is PlannedCard => PLAYABLE.includes(card.type);

function cardsOf(stops: readonly Stop[], type: TripCardType, level: WhoLevel, except: ReadonlySet<string>): PlannedCard[] {
  return stops.flatMap((stop) => stop.cards.filter(isTripCard)).filter((c) => c.type === type && c.level <= level && !except.has(c.id));
}

const anyOf = <T>(items: readonly T[], random: Random): T | undefined => (items.length > 0 ? items[Math.floor(random() * items.length)] : undefined);

/** The level is not only a limit: 18+ made of questions for parents would be no 18+. */
function levelsInOrder(level: WhoLevel, random: Random): WhoLevel[] {
  if (level === 0) return [0];
  if (level === 1) return random() < FRIENDS_SHARE ? [1, 0] : [0, 1];
  return [2, 1, 0];
}

type Pickable = Pick<StopCard, 'id' | 'level' | 'text'>;

function pickFresh<Card extends Pickable>(cards: readonly Card[], seen: readonly string[], level: WhoLevel, random: Random): Card | undefined {
  const fresh = cards.filter((card) => !seen.includes(card.id));
  for (const wanted of levelsInOrder(level, random)) {
    const card = anyOf(fresh.filter((c) => c.level === wanted), random);
    if (card) return card;
  }
  return undefined;
}

/** What was shown the longest time ago. */
function pickOldest<Card extends Pickable>(cards: readonly Card[], seen: readonly string[]): Card | undefined {
  return cards.toSorted((a, b) => seen.indexOf(a.id) - seen.indexOf(b.id))[0];
}

interface Known {
  except: ReadonlySet<string>;
  seen: readonly string[];
}

/** An own question the room has not seen, then a new one of the game's, then the oldest of them all. Own ones have no level and no theme. */
function pickQuestion(
  { own = [] }: Questions,
  cards: readonly PlannedCard[],
  type: TripCardType,
  { except, seen }: Known,
  level: WhoLevel,
  random: Random,
): PlannedCard | undefined {
  const mine = own.filter((card) => card.type === type && !except.has(card.id));
  return anyOf(mine.filter((card) => !seen.includes(card.id)), random) ?? pickFresh(cards, seen, level, random) ?? pickOldest([...mine, ...cards], seen);
}

/** Random stops, those the room has not been to first, then the ones it was at the longest time ago. */
function chooseStops(stops: readonly Stop[], settings: WhoSettings, seen: readonly string[], random: Random): Stop[] {
  const { level } = settings;
  const count = stopsNeeded(settings);
  const inOrder = shuffle(stops, random).sort((a, b) => seen.indexOf(a.id) - seen.indexOf(b.id));
  const adult = inOrder.filter((stop) => stop.level === ADULT_LEVEL);
  const first = level === ADULT_LEVEL ? adult.slice(0, adultStops(count)) : [];
  const others = inOrder.filter((stop) => stop.level !== ADULT_LEVEL);
  const chosen = [...first, ...others, ...adult.slice(first.length)].slice(0, count);
  return shuffle(chosen, random);
}

/**
 * The whole trip at once: which stops, and which cards at each. No card twice in a trip; what the
 * room has seen comes only when there is nothing new left. Only for settings with enough stops.
 */
export function buildPlan(
  content: Questions & Pick<WhoContent, 'facts'>,
  settings: WhoSettings,
  seen: Pick<WhoMemory, 'seenCards' | 'seenStops'>,
  random: Random,
  players: number,
): PlannedStop[] {
  const facts = content.facts.filter(({ level }) => level <= settings.level);
  const used = new Set<string>();
  const special = chosenSpecialCards(settings, players);
  // Those the room hasn't had for longest come first: their questions are remembered in the order they were played.
  const lastPlayed = (type: string) => seen.seenCards.findLastIndex((id) => id.startsWith(`${type}.`));
  const withCamera = shuffle(CAMERA_CARDS, random).sort((a, b) => lastPlayed(a) - lastPlayed(b));
  return chooseStops(allowedStops(content, settings), settings, seen.seenStops, random).map((stop, i) => {
    const last = special[i];
    const types: TripCardType[] = [...(last ? CARDS_OF_A_STOP : CARDS_OF_A_PLAIN_STOP)];
    // Between the questions and the special card, which stays the last of the stop.
    const camera = withCamera[cameraStops(settings).indexOf(i)];
    if (camera) types.push(camera);
    if (last) types.push(last);
    const cards: PlannedStop['cards'] = types.map((type) => {
      // Its questions are chosen when it begins (`dealRemix`, `dealContext`, `dealMimic`, `dealDoodle`, `dealWarp`): only then it is known for how many.
      if (type === 'remix' || type === 'context' || type === 'mimic' || type === 'doodle' || type === 'warp') return { type, id: `${stop.id}.${type}` };
      const left = facts.filter(({ id }) => !used.has(id));
      const card = type === 'truthWorld'
        ? (pickFresh(left, seen.seenCards, settings.level, random) ?? pickOldest(left, seen.seenCards))
        : pickQuestion(content, cardsOf([stop], type, settings.level, used), type, { except: used, seen: seen.seenCards }, settings.level, random);
      if (!card) throw new Error(`Stop "${stop.id}" has too few "${type}" cards`);
      used.add(card.id);
      return { type, id: card.id };
    });
    return { id: stop.id, cards };
  });
}

/** A trip for two: the same questions, no special cards, and topics for telepathy, which belong to no stop. */
export function syncPlan(content: Questions & Pick<WhoContent, 'sync'>, settings: WhoSettings, seen: Pick<WhoMemory, 'seenCards' | 'seenStops'>, random: Random): PlannedStop[] {
  const used = new Set<string>();
  const topics = content.sync.filter(({ level }) => level <= settings.level);
  const take = (type: TripCardType, card: Pickable | undefined) => {
    if (!card) throw new Error(`Too few "${type}" cards`);
    used.add(card.id);
    return { type, id: card.id };
  };
  return chooseStops(allowedStops(content, settings), settings, seen.seenStops, random).map((stop) => ({
    id: stop.id,
    cards: [
      ...CARDS_OF_A_PLAIN_STOP.map((type) =>
        take(type, pickQuestion(content, cardsOf([stop], type, settings.level, used), type, { except: used, seen: seen.seenCards }, settings.level, random)),
      ),
      ...Array.from({ length: TOPICS_OF_A_SYNC_STOP }, () => {
        const left = topics.filter(({ id }) => !used.has(id));
        return take('sync', pickFresh(left, seen.seenCards, settings.level, random) ?? pickOldest(left, seen.seenCards));
      }),
    ],
  }));
}

export function syncCard({ sync }: Pick<WhoContent, 'sync'>, id: string): SyncCard {
  const { text } = sync.find((topic) => topic.id === id)!;
  return { type: 'sync', id, text };
}

/** After the last stop. It is a stop of its own, so that nothing else has to know how a trip ends. */
export const FINAL_ID = 'final';
export const finalStop = (type: WhoFinal): PlannedStop => ({ id: FINAL_ID, cards: [{ type, id: FINAL_ID }] });

/** `order`: whose turn is when. */
export const dealFinal = (length: WhoLength, order: readonly string[], random: Random): FinalCard => ({
  type: 'twoTruths', id: FINAL_ID, length, order, places: Object.fromEntries(order.map((id) => [id, shuffle([0, 1, 2], random)])),
});

/** Nobody gets the same portrait twice. Three players have only two others each: the last one they get is their own. */
export function dealPassItOn(length: WhoLength, players: Players, random: Random): PassCard {
  const others = shuffle(Array.from({ length: players.length - 1 }, (_, i) => i + 1), random);
  return {
    type: 'passItOn', id: FINAL_ID, length, circle: shuffle(players.map(({ id }) => id), random), shifts: [...others, 0].slice(0, WHO_PASSES.length), seed: newSeed(random),
  };
}

/** Another card of the same type: an own one, else of this stop if it has a new one, else new from another stop, else an old one. */
export function anotherCard(
  content: Questions,
  settings: WhoSettings,
  { stopId, type, except, seen }: { stopId: string; type: TripCardType; except: ReadonlySet<string>; seen: readonly string[] },
  random: Random,
): PlannedCard | undefined {
  const allowed = allowedStops(content, settings);
  const here = cardsOf(allowed.filter((stop) => stop.id === stopId), type, settings.level, except);
  const anywhere = cardsOf(allowed, type, settings.level, except);
  const own = (content.own ?? []).filter((card) => card.type === type && !except.has(card.id));
  return (
    anyOf(own.filter((card) => !seen.includes(card.id)), random) ??
    pickFresh(here, seen, settings.level, random) ??
    pickFresh(anywhere, seen, settings.level, random) ??
    pickOldest([...own, ...anywhere], seen)
  );
}

/**
 * The next hero: whoever has been one the fewest times, by chance among equals, and never the same
 * player twice in a row. Somebody whose phone is offline only if there is nobody else.
 */
export function nextHero(
  players: readonly { id: string; offlineSince: number | null }[],
  { heroCounts, lastHero }: { heroCounts: Record<string, number>; lastHero: string | null },
  random: Random,
): string {
  const others = players.filter((p) => p.id !== lastHero);
  const here = others.filter((p) => p.offlineSince === null);
  const candidates = here.length > 0 ? here : others.length > 0 ? others : players;
  const count = (id: string) => heroCounts[id] ?? 0;
  const fewest = Math.min(...candidates.map((p) => count(p.id)));
  return anyOf(candidates.filter((p) => count(p.id) === fewest), random)!.id;
}

type Players = readonly { id: string; name: string }[];

/** The hero of a task is not among those who write about them, unless everybody is. */
function tasksFor(texts: readonly string[], groups: readonly string[][], players: Players, random: Random) {
  return groups.map((authors, i) => {
    const others = players.filter(({ id }) => !authors.includes(id));
    const hero = anyOf(others.length > 0 ? others : players, random)!;
    return { text: texts[i]!.replaceAll('{hero}', () => hero.name), authors };
  });
}

/** On a trip: a task for every battle, the first one is the plan's: of this stop while it has new ones. */
export function dealQuips(
  content: Questions,
  settings: WhoSettings,
  { stopId, first, except, seen }: { stopId: string; first: string; except: ReadonlySet<string>; seen: readonly string[] },
  players: Players,
  random: Random,
): QuipCard {
  const cards = [cardById(content, first)];
  const groups = pairUp(players.map(({ id }) => id), random);
  while (cards.length < groups.length) {
    const used = new Set([...except, ...cards.map(({ id }) => id)]);
    const card = anotherCard(content, settings, { stopId, type: 'quip', except: used, seen }, random);
    if (!card) throw new Error('Too few "quip" cards');
    cards.push(card);
  }
  const tasks = tasksFor(cards.map(({ text }) => text), groups, players, random);
  return { type: 'quip', format: 'single', id: first, ids: cards.map(({ id }) => id), tasks };
}

/** Questions that belong to no stop, no two the same. A trip of one kind of cards may run out of them: then the old ones come again. */
function choosePrompts<Prompt extends Pickable>(all: readonly Prompt[], count: number, level: WhoLevel, { except, seen }: Known, random: Random): Prompt[] {
  const chosen: Prompt[] = [];
  while (chosen.length < count) {
    const left = all.filter((prompt) => prompt.level <= level && !chosen.includes(prompt));
    const unused = left.filter((prompt) => !except.has(prompt.id));
    const prompt = pickFresh(unused, seen, level, random) ?? pickOldest(unused, seen) ?? pickOldest(left, seen);
    if (!prompt) throw new Error('Too few questions');
    chosen.push(prompt);
  }
  return chosen;
}

/** "Out of context": a question for everybody, and who gets whose answer. */
export function dealContext({ context }: Pick<WhoContent, 'context'>, id: string, level: WhoLevel, known: Known, players: Players, random: Random): ContextCard {
  const questions = choosePrompts(context, players.length, level, known, random);
  const ids = players.map((player) => player.id);
  return {
    type: 'context',
    id,
    ids: questions.map((question) => question.id),
    questions: Object.fromEntries(ids.map((playerId, i) => [playerId, questions[i]!.text])),
    circle: shuffle(ids, random),
    places: shuffle(ids, random),
  };
}

/** "Make this face": one situation for everybody. */
export function dealMimic({ mimic }: Pick<WhoContent, 'mimic'>, id: string, level: WhoLevel, known: Known, random: Random): MimicCard {
  const [situation] = choosePrompts(mimic, 1, level, known, random);
  return { type: 'mimic', id, ids: [situation!.id], emoji: situation!.emoji, text: situation!.text };
}

/** The ids of a card's drawings begin with it. */
const newSeed = (random: Random): string => Math.floor(random() * 2 ** 32).toString(36);

/** "Finish the friend": one topic for everybody. */
export function dealDoodle({ doodle }: Pick<WhoContent, 'doodle'>, id: string, level: WhoLevel, known: Known, players: Players, random: Random): DoodleCard {
  const [topic] = choosePrompts(doodle, 1, level, known, random);
  return {
    type: 'doodle', id, ids: [topic!.id], text: topic!.text, places: shuffle(players.map((player) => player.id), random), seed: newSeed(random),
  };
}

/** "Stretch your face": one task for everybody. */
export function dealWarp({ warp }: Pick<WhoContent, 'warp'>, id: string, level: WhoLevel, known: Known, random: Random): WarpCard {
  const [task] = choosePrompts(warp, 1, level, known, random);
  return { type: 'warp', id, ids: [task!.id], text: task!.text, seed: newSeed(random) };
}

/** "In other people's words": a warm-up for everybody and a question for every battle. They belong to no stop. */
export function dealRemix(
  { remix }: Pick<WhoContent, 'remix'>,
  id: string,
  level: WhoLevel,
  known: Known,
  players: Players,
  random: Random,
): RemixCard {
  const groups = pairUp(players.map((player) => player.id), random);
  const warmups = choosePrompts(remix.warmups, players.length, level, known, random);
  const questions = choosePrompts(remix.questions, groups.length, level, known, random);
  return {
    type: 'remix',
    id,
    ids: [...warmups, ...questions].map((prompt) => prompt.id),
    warmups: Object.fromEntries(players.map((player, i) => [player.id, warmups[i]!.text])),
    tasks: groups.map((authors, i) => ({ text: questions[i]!.text, authors })),
    common: remix.common,
    spare: remix.spare,
    seed: Math.floor(random() * 2 ** 32),
  };
}

/** Which lies of the game's own come first and where each option will stand. */
function dealtLies(own: readonly string[], players: number, random: Random): { decoys: string[]; places: number[] } {
  const places = Array.from({ length: optionsAtMost(players, { decoys: own }) }, (_, i) => i);
  return { decoys: shuffle(own, random), places: shuffle(places, random) };
}

export const dealHeroTruth = ({ id, text, hint, decoys }: Extract<PlannedCard, { type: 'truthHero' }>, players: number, random: Random): HeroTruthCard => ({
  type: 'truthHero', id, text, hint, ...dealtLies(decoys, players, random),
});

export const dealWhose = ({ id, text }: Extract<PlannedCard, { type: 'whose' }>, players: Players, random: Random): WhoseCard => ({
  type: 'whose', id, text, order: shuffle(players.map((player) => player.id), random),
});

/** A fact with all that is left to chance decided at once. */
function dealt({ topics }: Pick<WhoContent, 'topics'>, { id, text, hint, truth, accept, decoys, source, topic }: WorldFact, players: number, random: Random): DealtFact {
  return { id, text, hint, truth, accept, source, topic: topics[topic]!, ...dealtLies(decoys, players, random) };
}

/** On a trip: the plan's fact. */
export function dealFact(content: Pick<WhoContent, 'facts' | 'topics'>, id: string, players: number, random: Random): FactCard {
  return { type: 'truthWorld', id, facts: [dealt(content, content.facts.find((fact) => fact.id === id)!, players, random)] };
}

/** On an evening of lies: a fact for each of a few topics, first of all those with something new for the room. */
export function dealTopics(
  content: Pick<WhoContent, 'facts' | 'topics'>,
  id: string,
  { except, seen }: { except: ReadonlySet<string>; seen: readonly string[] },
  players: number,
  random: Random,
): FactCard {
  const picked = shuffle(Object.keys(content.topics), random).flatMap((topic) => {
    const left = content.facts.filter((fact) => fact.topic === topic && !except.has(fact.id));
    return pickFresh(left, seen, 0, random) ?? pickOldest(left, seen) ?? [];
  });
  const facts = picked.sort((a, b) => Number(seen.includes(a.id)) - Number(seen.includes(b.id))).slice(0, TOPICS_TO_CHOOSE);
  return { type: 'truthWorld', id, facts: shuffle(facts, random).map((fact) => dealt(content, fact, players, random)) };
}

/** Three facts, three more, and one for the final. Which ones: `dealTopics`, when the time comes. */
export const liesPlan = (): PlannedStop[] =>
  FACTS_OF_ROUNDS.map((facts, round) => ({
    id: `lies.${round + 1}`,
    cards: Array.from({ length: facts }, (_, i) => ({ type: 'truthWorld', id: `lies.${round + 1}.${i + 1}` })),
  }));

/** The evening of lies about us: one card with everybody's turns, then the final of a trip. */
export const aboutUsPlan = (): PlannedStop[] => [{ id: 'us.1', cards: [{ type: 'aboutUs', id: 'us.1' }] }, finalStop('twoTruths')];

type HeroTruthQuestion = Extract<PlannedCard, { type: 'truthHero' }>;

/** A question about somebody, of any theme: the evening has no stops. undefined: there is none left. */
export function questionAboutUs(
  { stops }: Pick<WhoContent, 'stops'>,
  level: WhoLevel,
  { except, seen }: { except: ReadonlySet<string>; seen: readonly string[] },
  hero: { name: string },
  players: number,
  random: Random,
): HeroTruthCard | undefined {
  const left = cardsOf(stops, 'truthHero', level, except) as HeroTruthQuestion[];
  const question = pickFresh(left, seen, level, random) ?? pickOldest(left, seen);
  // Everybody's name is in their own question: the card has no single hero.
  return question && dealHeroTruth({ ...question, text: question.text.replaceAll('{hero}', () => hero.name) }, players, random);
}

/** A question for everybody, and who comes when. */
export function dealAboutUs(
  content: Pick<WhoContent, 'stops'>,
  id: string,
  level: WhoLevel,
  { except, seen }: { except: ReadonlySet<string>; seen: readonly string[] },
  players: Players,
  random: Random,
): AboutUsCard {
  const used = new Set(except);
  const questions: Record<string, HeroTruthCard> = {};
  for (const player of players) {
    const question = questionAboutUs(content, level, { except: used, seen }, player, players.length, random);
    if (!question) throw new Error('Too few "truthHero" cards');
    used.add(question.id);
    questions[player.id] = question;
  }
  return { type: 'aboutUs', id, questions, order: shuffle(players.map(({ id }) => id), random) };
}

/** The evening of jokes. What is on its cards is decided when each round begins: `dealRound`. */
export const jokesPlan = (): PlannedStop[] =>
  Array.from({ length: EVENING_ROUNDS }, (_, i) => ({ id: `jokes.${i + 1}`, cards: [{ type: 'quip', id: `jokes.${i + 1}` }] }));

/** A round (from 0) of the evening of jokes, or its final: tasks of all the themes. */
export function dealRound(
  content: Questions & Pick<WhoContent, 'triples'>,
  level: WhoLevel,
  { round, except, seen }: { round: number; except: ReadonlySet<string>; seen: readonly string[] },
  players: Players,
  random: Random,
): QuipCard {
  const isFinal = round === EVENING_ROUNDS - 1;
  const ids = players.map(({ id }) => id);
  const groups = isFinal ? pairUp(ids, random) : inCircle(ids, random);
  const cards: Pickable[] = [];
  while (cards.length < groups.length) {
    const used = new Set([...except, ...cards.map(({ id }) => id)]);
    const triples = content.triples.filter((card) => card.level <= level && !used.has(card.id));
    const card = isFinal
      ? (pickFresh(triples, seen, level, random) ?? pickOldest(triples, seen))
      : pickQuestion(content, cardsOf(content.stops, 'quip', level, used), 'quip', { except: used, seen }, level, random);
    if (!card) throw new Error('Too few tasks for a round of jokes');
    cards.push(card);
  }
  const tasks = tasksFor(cards.map(({ text }) => text), groups, players, random);
  return { type: 'quip', format: isFinal ? 'triple' : 'double', id: cards[0]!.id, ids: cards.map(({ id }) => id), tasks };
}
