// "Кто из нас?": constants, the settings and what a phone is sent. The rules are in docs/SPEC-who.md.
import type { Drawing, DrawingEntry } from './drawing.js';
import type { WHO } from './games.js';
import type { Warp, WarpEntry } from './warp.js';
import type { PackLang } from './packLimits.js';
import type {
  EnterResult,
  RoomActionErrorCode,
  RoomClientToServerEvents,
  RoomServerToClientEvents,
  RoomViewOf,
} from './room.js';

/** How many stops a trip has. */
export const WHO_STOPS = { short: 2, normal: 4, long: 6 } as const;
export const WHO_LENGTHS = ['short', 'normal', 'long'] as const satisfies readonly (keyof typeof WHO_STOPS)[];
export type WhoLength = (typeof WHO_LENGTHS)[number];

/** Everybody in the room has an animal of their own: more of them than places, so they are not known in advance. */
export const WHO_AVATARS = [
  '🦊', '🐼', '🐸', '🐙', '🦉', '🐯', '🐷', '🦄', '🐨', '🐵', '🐧', '🦁', '🐮', '🐰', '🐻', '🐔', '🦖', '🐳', '🦔', '🐝',
] as const;

/** Who is at the table. 0: with parents, 1: with friends, 2: 18+ (everybody has to agree). */
export const WHO_LEVELS = [0, 1, 2] as const;
export type WhoLevel = (typeof WHO_LEVELS)[number];
export const ADULT_LEVEL = 2 satisfies WhoLevel;

export const WHO_THEMES = [
  'travel', 'love', 'internet', 'home', 'work', 'family', 'money', 'nostalgia', 'tech', 'health', 'party',
] as const;
export type WhoTheme = (typeof WHO_THEMES)[number];

/** Every time limit is multiplied by it. */
export const WHO_PACE = { calm: 1.5, normal: 1, fast: 0.7 } as const;
export const WHO_PACES = ['calm', 'normal', 'fast'] as const satisfies readonly (keyof typeof WHO_PACE)[];
export type WhoPace = (typeof WHO_PACES)[number];

/** The languages the questions are in. */
export const WHO_LANGS = ['ru', 'uk', 'en'] as const satisfies readonly PackLang[];
export type WhoLang = (typeof WHO_LANGS)[number];

/** Cards of one stop about one player, the hero. */
export const HEROES_PER_STOP = 2;

/** With fewer players a trip has no "whose fact is it" and no "in other people's words": there is hardly anybody to guess from, or to take the words of. */
export const MIN_WHOSE_PLAYERS = 4;

/** The cards that end a stop, one each. */
export type WhoSpecialCard = 'whose' | 'truthHero' | 'quip' | 'truthWorld' | 'remix' | 'context';
/** By stops, as many as WHO_STOPS has. */
const SPECIAL_CARDS = {
  short: ['whose', 'quip'],
  normal: ['whose', 'truthHero', 'quip', 'truthWorld'],
  long: ['whose', 'truthHero', 'quip', 'truthWorld', 'remix', 'context'],
} as const satisfies Record<WhoLength, readonly WhoSpecialCard[]>;
const SPECIAL_CARDS_OF_THREE = {
  short: ['truthHero', 'quip'],
  normal: ['truthHero', 'quip', 'truthWorld', 'truthHero'],
  long: ['truthHero', 'quip', 'truthWorld', 'truthHero', 'quip', 'truthWorld'],
} as const satisfies Record<WhoLength, readonly WhoSpecialCard[]>;
/** "Out of context" is not for parents: nobody can tell what will be written. */
export const MIN_CONTEXT_LEVEL = 1 satisfies WhoLevel;
/** Which special card each stop has if the host turns none of them off. */
export function specialCards({ length, level }: Pick<WhoSettings, 'length' | 'level'>, players: number): readonly WhoSpecialCard[] {
  if (players < MIN_WHOSE_PLAYERS) return SPECIAL_CARDS_OF_THREE[length];
  return level >= MIN_CONTEXT_LEVEL ? SPECIAL_CARDS[length] : SPECIAL_CARDS[length].map((card) => (card === 'context' ? 'truthHero' : card));
}
/** The setting that turns each of them off. */
const SPECIAL_SETTING = { whose: 'whose', truthHero: 'heroTruth', quip: 'jokes', truthWorld: 'facts', remix: 'remix', context: 'context' } as const satisfies Record<WhoSpecialCard, keyof WhoSettings>;

/** The special card of every stop: instead of one turned off comes the next allowed one of the same trip, round and round. null: all are off. */
export function chosenSpecialCards(settings: Pick<WhoSettings, 'length' | 'level' | (typeof SPECIAL_SETTING)[WhoSpecialCard]>, players: number): (WhoSpecialCard | null)[] {
  const all = specialCards(settings, players);
  return all.map((_, stop) => [...all.slice(stop), ...all.slice(0, stop)].find((card) => settings[SPECIAL_SETTING[card]]) ?? null);
}

/** Cards that ask for photos. */
export const CAMERA_CARDS = ['mimic', 'doodle', 'warp'] as const;
/** The stops (from 0) that have one of them, before the special card and not instead of it. A short trip stays short. */
const CAMERA_STOPS = { short: [], normal: [1], long: [1, 3] } as const satisfies Record<WhoLength, readonly number[]>;
/** Which card is at which of these stops is chance, but those the room hasn't had for longest come first. */
export const cameraStops = ({ length, camera }: Pick<WhoSettings, 'length' | 'camera'>): readonly number[] => (camera ? CAMERA_STOPS[length] : []);

/** How a trip may end: "two truths and a lie", or "pass it on", portraits that everybody draws on. */
export const WHO_FINALS = ['twoTruths', 'passItOn'] as const;
export type WhoFinal = (typeof WHO_FINALS)[number];
/** "Pass it on": a portrait is passed so many times, each time to draw this. */
export const WHO_PASSES = ['hat', 'pet', 'background'] as const;
export type WhoPass = (typeof WHO_PASSES)[number];
/** The final of this program; null: it has none of these. Portraits need the camera. */
export function finalOf({ program, final, finalCard, camera }: Pick<WhoSettings, 'program' | 'final' | 'finalCard' | 'camera'>): WhoFinal | null {
  if (program === 'aboutUs') return 'twoTruths';
  if (program !== 'trip' || !final) return null;
  return finalCard === 'passItOn' && !camera ? 'twoTruths' : finalCard;
}

/** "Next" is the host's at once, everybody's after this. */
export const NEXT_FOR_ALL_MS = 15_000;
/** "Another question" can be asked for this long after the card has appeared. */
export const SWAP_MS = 10_000;

/** With fewer players the points would tell who voted how anyway. */
export const MIN_ANONYMOUS_PLAYERS = 4;

/** What the evening is made of: the trip with all kinds of cards, battles of jokes only, strange facts only, lies about one another, or a trip for two who play together. */
export const WHO_PROGRAMS = ['trip', 'jokes', 'lies', 'aboutUs', 'sync'] as const;
export type WhoProgram = (typeof WHO_PROGRAMS)[number];
/** An evening of jokes or of strange facts: two rounds and the final. Their points count once, twice, three times. */
export const EVENING_ROUNDS = 3;
/** Lying is fun for two already: the game adds lies of its own. */
export const minPlayersOf = (program: WhoProgram): number => (program === 'lies' || program === 'sync' ? 2 : 3);
/** null: as many as the room holds. */
export const maxPlayersOf = (program: WhoProgram): number | null => (program === 'sync' ? 2 : null);
/** "In sync", for two: this many stops. */
export const SYNC_STOPS = 3;
/** How many stops the themes must have; an evening needs none. */
export function stopsNeeded({ program, length }: Pick<WhoSettings, 'program' | 'length'>): number {
  if (program === 'sync') return SYNC_STOPS;
  return program === 'trip' ? WHO_STOPS[length] : 0;
}

export interface WhoSettings {
  program: WhoProgram;
  /** Battles of jokes on a trip. `length`, `themes`, `whose`, `facts`, `heroTruth`, `remix`, `context`, `camera`, `final`, `finalCard` and this are only for the trip. */
  jokes: boolean;
  /** "Whose fact is it" on a trip, from MIN_WHOSE_PLAYERS on: see `specialCards`. */
  whose: boolean;
  /** Strange facts to lie about on a trip; a short one has no place for them. */
  facts: boolean;
  /** "The truth about the hero" on a trip: see `specialCards`. */
  heroTruth: boolean;
  /** "In other people's words" on a long trip: see `specialCards`. */
  remix: boolean;
  /** "Out of context" on a long trip, not with parents: see `specialCards`. */
  context: boolean;
  /** The cards of a trip that ask for photos, see `cameraStops`. */
  camera: boolean;
  /** The host's own packs of questions that are played, of those in the room (`ownPacks`). Their questions come first. */
  packIds: string[];
  /** One more card after the last stop of a trip. Without it the last stop counts double. */
  final: boolean;
  /** Which one: see `finalOf`. */
  finalCard: WhoFinal;
  length: WhoLength;
  /** Not for an evening of strange facts: they are for any table. */
  level: WhoLevel;
  /** In the order of WHO_THEMES. May be too few to start (`stopsAvailable`). */
  themes: WhoTheme[];
  pace: WhoPace;
  /**
   * The questions, the same for the whole room: players write lies to stand beside the truth, and a
   * truth in another language would give itself away. Everything else is in each player's own language.
   */
  lang: WhoLang;
  /** Votes are shown without names. Works from MIN_ANONYMOUS_PLAYERS on. */
  anonymous: boolean;
}

/** What the host chooses from. */
export interface WhoCatalogInfo {
  /** How many stops the theme has on each level. */
  themes: { id: WhoTheme; stops: Record<WhoLevel, number> }[];
}

/** The most own packs in one room. */
export const MAX_WHO_PACKS = 10;
export interface WhoPackInfo {
  id: string;
  title: string;
  questions: number;
}

/** 18+: how many have agreed. Who has not is nobody's business, so names are never sent. */
export interface AdultCheck {
  confirmed: number;
  total: number;
  /** Have you? */
  mine: boolean;
}

export type WhoStepKind =
  /** The narrator describes the stop. */
  | 'intro'
  /** Everybody answers in secret: chooses or writes. A card may have several of them, each with its reveal. */
  | 'choice'
  /** Who answered what. */
  | 'reveal'
  /** The stop is over. */
  | 'table';

export interface WhoStep {
  /** Every move says which step it is for: a second tap on "Next" does not turn two screens. */
  id: string;
  kind: WhoStepKind;
  /** Server time (ms) when it ends by itself; null: only by "Next". */
  endsAt: number | null;
  durationMs: number | null;
  /** From when (server time, ms) everybody may press "Next"; null: there is no such button. */
  nextForAllAt: number | null;
}

interface WhoCardBase {
  /** Its number at this stop, from 1. */
  number: number;
  total: number;
  text: string;
  /** Somebody asked for another question (nobody is told who). */
  swapped: boolean;
  /** Until when (server time, ms) you may ask for another question; null: you may not. */
  swapUntil: number | null;
  /** While they answer: only how many have, never who. */
  answered: { count: number; total: number };
  /** The hero never answered: nobody gets anything for this card. */
  cancelled: boolean;
  /** Your joker, which doubles your points; null: there can be none on this card. */
  joker: { left: number; mine: boolean } | null;
  /**
   * On the reveal: player id -> points, and who had a joker on the card (counted in the points).
   * Not for anonymous votes: until the table nobody knows (where they look for the truth you are sent your own points).
   */
  points: Record<string, number> | null;
  jokers: string[] | null;
  /** On the reveal, "in sync" only: have the two given the same answer? null: not such a card, or it doesn't count. */
  isMatch: boolean | null;
}

/** "Who of us…": everybody names a player, themselves too. */
export interface WhoVoteCard extends WhoCardBase {
  type: 'vote';
  candidates: string[];
  /** Your answer: a player's id. */
  mine: string | null;
  /** On the reveal: player id -> how many named them. */
  counts: Record<string, number> | null;
  /** On the reveal: voter id -> whom they named; never sent if the votes are anonymous. */
  votes: Record<string, string> | null;
}

/** "What will the hero do": the hero answers honestly, the others guess. */
export interface WhoHeroCard extends WhoCardBase {
  type: 'hero';
  heroId: string;
  options: string[];
  /** The options are pictures. */
  pictures: boolean;
  /** Your answer: the number of the option, from 0. */
  mine: number | null;
  /** On the reveal: what the hero chose, and player id -> their guess. */
  truth: { answer: number; guesses: Record<string, number> } | null;
}


/**
 * "The funniest of all": first everybody writes a joke (`entry`), then the battles, one by one
 * (`battle`). `text` is your own task, then the task of the battle.
 * A joke of three answers has them on three lines.
 */
export interface WhoQuipCard extends WhoCardBase {
  type: 'quip';
  /** While they write; null for whoever doesn't, and later. */
  entry: WhoTextEntry | null;
  /** While they write, if you have several: one for each field, and `text` is empty. */
  ownTasks: string[] | null;
  /** null: they still write, or (on the reveal) nobody has written anything. */
  battle: WhoBattle | null;
  /** Your vote: the number of the joke. */
  mine: number | null;
}

/** A few jokes on one task, without names until the votes are over. */
export interface WhoBattle {
  number: number;
  total: number;
  jokes: string[];
  /** Which of them is yours. */
  own: number | null;
  /** Are you one of those who vote? */
  canVote: boolean;
  /** Votes for each joke: on the reveal, and before it for the authors who only watch. */
  counts: number[] | null;
  /** On the reveal. `votes`: voter id -> the number of the joke; null on a trip with anonymous votes. */
  outcome: {
    authors: string[];
    /** The same as another one here: no points. */
    same: boolean[];
    /** false: there was nothing to choose from, and nobody voted. */
    voted: boolean;
    /** Which joke has got every vote. */
    knockout: number | null;
    votes: Record<string, number> | null;
  } | null;
}

/** The warm-up of "in other people's words" must have so many: the others will need them. */
export const MIN_WARMUP_WORDS = 5;
/** Words as people count them: something with a letter or a digit in it. */
export const countWords = (text: string): number => text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;

/**
 * "In other people's words": everybody answers a harmless question (`entry`), the answers are cut into
 * words and dealt to the others, and a new question is answered with those only (`words`). Then the
 * battles, as in "the funniest of all". `text` is your question, then your task, then the battle's.
 */
export interface WhoRemixCard extends WhoCardBase {
  type: 'remix';
  /** While they write the warm-up. */
  entry: WhoTextEntry | null;
  /** While they put the answers together. */
  words: WhoWordEntry | null;
  battle: WhoBattle | null;
  mine: number | null;
}

/**
 * "Out of context": everybody answers a question of their own (`text`, `entry`); then gets the answer of
 * somebody else (`quote`) and writes a headline that makes it ridiculous (`entry`); then all the pairs
 * are there, and the funniest is chosen.
 */
export interface WhoContextCard extends WhoCardBase {
  type: 'context';
  /** While they write: the answer, then the headline. */
  entry: WhoTextEntry | null;
  /** Whose answer you write a headline for; null: not now. Its question is not told before the reveal. */
  quote: { playerId: string; answer: string } | null;
  /** null: they still write, or (on the reveal) there is nothing. `victimId`: whose answer it is. */
  pairs: { headline: string; answer: string; victimId: string }[] | null;
  /** The numbers of the pairs with your headline or your answer: you can't choose them. */
  own: number[];
  canVote: boolean;
  /** Your vote: the number of the pair. */
  mine: number | null;
  /** On the reveal, for each pair. */
  outcome: {
    /** Of the headlines. */
    authors: string[];
    questions: string[];
    counts: number[];
    /** false: there was nothing to choose from. */
    voted: boolean;
    /** Voter id -> the number of the pair; null on a trip with anonymous votes. */
    votes: Record<string, number> | null;
  } | null;
}

/** What you have to put an answer together from. A word is its number: the dealt ones come first, then the common ones. */
export interface WhoWordEntry {
  /** Each may be taken once. */
  dealt: string[];
  /** Everybody has these, and may take them again and again. */
  common: string[];
  /** The numbers of the words, in the order of the answer. */
  picked: number[];
  /** Sent, and not being changed. */
  ready: boolean;
  /** No more words than this. */
  most: number;
}

/** Everybody writes something for the gap (`entry`), then the truth is looked for among the lies (`options`), which all look alike. */
interface WhoBluffCard extends WhoCardBase {
  /** In what form to write: "whom?". */
  hint: string;
  /** While they write. */
  entry: WhoTextEntry | null;
  /** null: not yet. */
  options: string[] | null;
  /** Which of them is yours. */
  own: number | null;
  /** Your answer: the number of the option. */
  mine: number | null;
}

/** Who has believed what. */
export interface WhoChosen {
  /** Of each option. */
  counts: number[];
  /** Player id -> the number of the option; null on a trip with anonymous votes. */
  choices: Record<string, number> | null;
}

export interface WhoBluffOutcome extends WhoChosen {
  truth: number;
  /** Of each option: several, if they have written the same; nobody: the truth or a lie of the game's own. */
  authors: string[][];
}

/** "Truth or nonsense": a real fact with a gap, and everybody lies about it. */
export interface WhoTruthCard extends WhoBluffCard {
  type: 'truthWorld';
  /** On an evening of lies, before the fact: one player chooses what it will be about, `text` is empty, `mine` is the topic. */
  topic: { chooserId: string; options: string[] } | null;
  /** You have written the truth itself: now a lie is wanted. Nobody else is told. */
  knew: boolean;
  /** On the reveal. `source`: where to read about it, an https link. */
  outcome: (WhoBluffOutcome & { source: string }) | null;
}

/** "The truth about the hero": the hero writes the truth, the others lie about them. The hero doesn't choose. */
export interface WhoHeroTruthCard extends WhoBluffCard {
  type: 'truthHero';
  heroId: string;
  /** On an evening of lies about us: whose turn it is of how many. null: a card of a trip, everybody still writes about themselves, or (on the reveal) there is nobody to speak about. */
  turn: { number: number; total: number } | null;
  /**
   * The same evening, before the turns: everybody writes the truth about themselves (`heroId` is you).
   * `heroes`: only so many of the truths will be played; null: everybody's.
   */
  survey: { heroes: number | null } | null;
  /** For the hero only, while the others choose. */
  watching: WhoChosen | null;
  /** On the reveal. `matched`: whose lie was the truth; it is their answer, their choice is not counted. */
  outcome: (WhoBluffOutcome & { matched: string[] }) | null;
}

/** The final, "two truths and a lie": first everybody writes (`entry`), then the others look for the lie of each (`turn`). */
export interface WhoFinalCard extends WhoCardBase {
  type: 'twoTruths';
  /** While they write: two truths, then the lie. */
  entry: WhoTextEntry | null;
  /** Whose statements are on the screens; null: they still write, or (on the reveal) there are none. */
  turn: { authorId: string; number: number; total: number; statements: string[] } | null;
  /** Your answer: the number of the statement. */
  mine: number | null;
  /** For the author only, while the others choose. */
  watching: WhoChosen | null;
  /** On the reveal. */
  outcome: (WhoChosen & { lie: number }) | null;
}

/** "Whose fact is it": everybody writes about themselves (`entry`), `text` is the topic; then the facts one by one (`turn`), and everybody names the author. */
export interface WhoWhoseCard extends WhoCardBase {
  type: 'whose';
  /** While they write. */
  entry: WhoTextEntry | null;
  /** null: they still write, or (on the reveal) there were too few facts. `isMine`: only you are told, and your answer doesn't count. */
  turn: { number: number; total: number; fact: string; isMine: boolean } | null;
  /** Whom you can name: everybody but you. */
  candidates: string[];
  /** Your answer: a player's id. */
  mine: string | null;
  /** On the reveal. */
  outcome: {
    authorId: string;
    /** Who has written the same: their names are right too. */
    same: string[];
    /** Player id -> how many have named them; the author's answer is not here. */
    counts: Record<string, number>;
    /** Who has named whom; null on a trip with anonymous votes. */
    choices: Record<string, string> | null;
  } | null;
}

/** "Telepathy", for two: both write the first thing that comes to mind about `text`. */
export interface WhoSyncCard extends WhoCardBase {
  type: 'sync';
  /** While they write. */
  entry: WhoTextEntry | null;
  /** On the reveal. `answers`: player id -> what they have written, if anything; `same`: who says that both mean the same. */
  outcome: { answers: Record<string, string>; same: string[] } | null;
}

/** Instead of a photo: this player goes on without one. */
export const WHO_NO_PHOTO = 'no-photo';

/**
 * "Make this face": `text` is a situation, everybody takes a selfie with the face for it (`entry`; the photo
 * itself goes to /api/photos), then the best of them (`pictures`) is chosen.
 */
export interface WhoMimicCard extends WhoCardBase {
  type: 'mimic';
  emoji: string;
  /** While the photos are taken. `photo`: the id of yours; `skipped`: you play without one. */
  entry: { photo: string | null; skipped: boolean } | null;
  /** null: they are still being taken. On the reveal there may be less than two, then nobody has voted. `photo`: null if its author has left. */
  pictures: { authorId: string; photo: string | null }[] | null;
  canVote: boolean;
  /** Your vote: whose photo. */
  mine: string | null;
  /** On the reveal. */
  outcome: {
    /** Player id -> votes for their photo. */
    counts: Record<string, number>;
    voted: boolean;
    /** Voter id -> whose photo; null on a trip with anonymous votes. */
    votes: Record<string, string> | null;
  } | null;
}

/**
 * "Finish the friend": the hero takes a selfie, or there is none, then everybody draws on it, or on the
 * hero's animal; `text` is the topic. Then the best drawing is chosen. The drawings themselves come from DRAWINGS_API.
 */
export interface WhoDoodleCard extends WhoCardBase {
  type: 'doodle';
  heroId: string;
  /** On the reveal it is 'voting', too. */
  stage: 'photo' | 'drawing' | 'voting';
  /** The id of the hero's photo; null: there is none yet, or at all, or the hero has left. */
  photo: string | null;
  /** Your drawing, while you draw. */
  entry: DrawingEntry | null;
  /** Their ids, once all are drawn. There may be less than two, then nobody votes. */
  drawings: string[] | null;
  /** The number of yours. */
  own: number | null;
  canVote: boolean;
  /** Your vote: the number of the drawing. */
  mine: number | null;
  /** On the reveal, each by the number of the drawing. */
  outcome: {
    authors: string[];
    counts: number[];
    voted: boolean;
    /** Voter id -> the number of the drawing; null on a trip with anonymous votes. */
    votes: Record<string, number> | null;
  } | null;
}

/**
 * "Stretch your face": everybody takes a selfie (`selfie`), or doesn't, pulls and squeezes it, or their animal
 * (`entry`), for the same task (`text`), then the best face is chosen. What was done to them comes from DRAWINGS_API, too.
 */
export interface WhoWarpCard extends WhoCardBase {
  type: 'warp';
  /** On the reveal it is 'voting', too. */
  stage: 'photo' | 'warping' | 'voting';
  /** As in `WhoMimicCard`. */
  selfie: { photo: string | null; skipped: boolean } | null;
  /** Yours, while you change it; null: you have none. */
  photo: string | null;
  entry: WarpEntry | null;
  /** There may be less than two, then nobody votes. `photo`: null if there is none, or its author has left; `warp`: its id. */
  faces: { authorId: string; photo: string | null; warp: string }[] | null;
  canVote: boolean;
  /** Your vote: whose face. */
  mine: string | null;
  /** On the reveal, as in `WhoMimicCard`. */
  outcome: WhoMimicCard['outcome'];
}

/** A selfie and what is drawn on it, one drawing over another. */
export interface WhoPortrait {
  ownerId: string;
  /** null: there is none, or its owner has left. Then it is their animal. */
  photo: string | null;
  /** The ids of the drawings, for DRAWINGS_API; the first one lies under the others. */
  drawings: string[];
}

/**
 * The final "pass it on": everybody takes a selfie (`selfie`), or doesn't; then draws on the portraits of others,
 * another one each time (`portrait`, `entry`); then the best drawing of each pass is chosen (`portraits`).
 */
export interface WhoPassCard extends WhoCardBase {
  type: 'passItOn';
  /** On a reveal it is 'voting', too. */
  stage: 'photo' | 'drawing' | 'voting';
  /** What is drawn or chosen now; null: the photos are being taken, or (on the reveal) there was nothing to choose from. */
  pass: WhoPass | null;
  /** As in `WhoMimicCard`. */
  selfie: { photo: string | null; skipped: boolean } | null;
  /** The one you draw on, for your phone only, with what is on it already. With three players the last one is your own. */
  portrait: WhoPortrait | null;
  /** What you have added to it. */
  entry: DrawingEntry | null;
  /** To choose from: those with a drawing of this pass. */
  portraits: WhoPortrait[] | null;
  /** The number of the portrait with your drawing of this pass. */
  own: number | null;
  canVote: boolean;
  /** Your vote: the number of the portrait. */
  mine: number | null;
  /** On a reveal, each by the number of the portrait: whose drawing it is, how many votes it has. */
  outcome: {
    authors: string[];
    counts: number[];
    /** Voter id -> the number of the portrait; null on a trip with anonymous votes. */
    votes: Record<string, number> | null;
  } | null;
}

export type WhoCard = WhoWarpCard | WhoPassCard | WhoDoodleCard | WhoMimicCard | WhoSyncCard | WhoVoteCard | WhoHeroCard | WhoQuipCard | WhoRemixCard | WhoContextCard | WhoTruthCard | WhoHeroTruthCard | WhoFinalCard | WhoWhoseCard;

/** What you are writing on a card, for your phone only: it is there again after a reload. */
export interface WhoTextEntry {
  /** One for each field; '': nothing in it yet. */
  texts: string[];
  /** Sent, and not being changed. */
  ready: boolean;
  /** Of each text, in characters as `maxLength` of an input counts them. */
  maxLength: number;
}

/** "In sync": how many of the cards have matched. */
export interface WhoMatches {
  matched: number;
  /** Without those that don't count: the hero gave no answer. */
  cards: number;
}

export interface WhoTableRow {
  playerId: string;
  name: string;
  /** Equal points share a place. */
  place: number;
  points: number;
  /** Of them at the last stop. */
  gained: number;
  /** The place before it; null after the first stop. */
  before: number | null;
}

export interface WhoTrip {
  program: WhoProgram;
  /** A stop, or a round of an evening of jokes or lies, which has no title. `times`: its points count so many times. `isFinal`: the stops are over, it is the final of the trip. */
  stop: { number: number; total: number; title: string | null; times: number; isFinal: boolean };
  /** The votes of this trip are shown without names. */
  anonymous: boolean;
  /** After a stop: who is where. Not for "in sync": nobody is ahead there. */
  table: WhoTableRow[] | null;
  /** After a stop of "in sync": what has matched at it. */
  matches: WhoMatches | null;
  step: WhoStep;
  /** What the narrator says on the intro of a stop. */
  intro: string | null;
  card: WhoCard | null;
  /** Everybody who set off, by id: those who have left are still in the answers. */
  names: Record<string, string>;
  /** Too few are here: without them the trip ends at this moment (server time, ms). */
  endsWithoutPlayersAt: number | null;
}

/** One for each player at the end; only "company" may be given to several. */
export const WHO_TITLES = [
  'telepath', 'ownOpinion', 'star', 'greyCardinal', 'openBook', 'darkHorse', 'allIn', 'lightning',
  'philosopher', 'comeback', 'steady', 'secondThought', 'selfCritic', 'thrifty', 'soul', 'knockout', 'brevity', 'novelist', 'liar', 'lieDetector', 'company',
] as const;
export type WhoTitle = (typeof WHO_TITLES)[number];

export interface WhoResults {
  program: WhoProgram;
  /** Too few players were left to finish. */
  early: boolean;
  stops: number;
  cards: number;
  table: WhoTableRow[];
  /** Player id -> their title. */
  titles: Record<string, WhoTitle>;
  /** "In sync" has this instead of the table and the titles. */
  matches: WhoMatches | null;
  /** After the final "pass it on": what has come of it. Gone with the results. */
  portraits: WhoPortrait[];
}

/** The game as one player sees it. */
export interface WhoGameView {
  id: typeof WHO.id;
  settings: WhoSettings;
  /** Trips started in this room so far. */
  tripNumber: number;
  /** Stops of the chosen level and themes; a trip needs WHO_STOPS of them. */
  stopsAvailable: number;
  /** The hosts' own packs that are in the room, chosen or not: names and sizes only. */
  ownPacks: WhoPackInfo[];
  /** Player id -> their animal (an index in WHO_AVATARS); whoever has left the trip too. */
  avatars: Record<string, number>;
  /** What the narrator says now, in the language of the questions; null: nothing. */
  line: string | null;
  /** Only on the 18+ level. */
  adults: AdultCheck | null;
  /** Only while playing. */
  trip: WhoTrip | null;
  /** Only on the results screen. */
  results: WhoResults | null;
}

export type WhoRoomView = RoomViewOf<WhoGameView>;
export type WhoEnterResult = EnterResult<WhoRoomView, WhoCatalogInfo>;

/** What a player may do (the event game:action). `step` is the id of the step it is meant for. */
export type WhoAction =
  /** A player's id, WHO_NO_PHOTO, the number of an option, the texts, the numbers of the words, or a drawing; `joker`: with your joker on it. Can be changed until the step ends. */
  | { type: 'answer'; step: string; answer: string | number | string[] | number[] | Drawing | Warp; joker?: boolean }
  /** What is typed or drawn so far: it counts if the time runs out. After an answer: you are changing it. */
  | { type: 'draft'; step: string; texts: string[] | number[] | Drawing | Warp }
  | { type: 'next'; step: string }
  /** Another question instead of this one: once a trip for each player. */
  | { type: 'swap'; step: string }
  /** "Telepathy", on the reveal: we mean the same. It counts when both have said it. */
  | { type: 'same'; step: string }
  /** 18+: "I am 18, I play". */
  | { type: 'confirmAdult' }
  /** Host only: from the results back to the lobby. */
  | { type: 'toLobby' };

export type WhoErrorCode =
  | RoomActionErrorCode
  /** The start: the chosen themes have fewer stops than the trip needs. */
  | 'NOT_ENOUGH_STOPS'
  /** The start: the program is for two. */
  | 'TOO_MANY_PLAYERS'
  /** The start: 18+, and not everybody has agreed. */
  | 'NOT_ALL_ADULTS'
  /** The step it was meant for is over. */
  | 'STEP_OVER'
  /** "Next" is only the host's yet. */
  | 'TOO_EARLY'
  | 'INVALID_ANSWER'
  /** A joker: none left, or not on this card. */
  | 'NO_JOKER'
  /** Another question: the first seconds are over, or you have had yours. */
  | 'SWAP_OVER'
  | 'SWAP_USED'
  /** Another question: there is none left. */
  | 'NO_OTHER_CARD';

export type WhoClientToServerEvents = RoomClientToServerEvents<
  WhoRoomView,
  WhoCatalogInfo,
  WhoSettings,
  WhoAction,
  WhoErrorCode
>;
export type WhoServerToClientEvents = RoomServerToClientEvents<WhoRoomView>;
