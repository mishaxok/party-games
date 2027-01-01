// What a card is for the trip. Time, "Next", other questions and the queue of heroes are the trip's
// (trip.ts): a card knows only what is asked, what may be answered and what is shown.
import type { Artwork, Drawing, WhoContextCard, WhoDoodleCard, WhoFinalCard, WhoHeroCard, WhoHeroTruthCard, WhoMimicCard, WhoPassCard, WhoQuipCard, WhoRemixCard, WhoSyncCard, WhoTruthCard, WhoVoteCard, WhoWarpCard, WhoWhoseCard } from '@party/shared';
import type { Happening } from '../narrator.js';
import type { Points } from '../scoring.js';
import type { CardFacts } from '../tally.js';
import type { Guess } from '../knowing.js';
import type { TripCard, TripCardType } from '../plan.js';

/** The part of a card's view that is its own. */
export type CardView =
  | Omit<WhoVoteCard, keyof CommonView>
  | Omit<WhoHeroCard, keyof CommonView>
  | Omit<WhoHeroTruthCard, keyof CommonView>
  | Omit<WhoFinalCard, keyof CommonView>
  | Omit<WhoWhoseCard, keyof CommonView>
  | Omit<WhoSyncCard, keyof CommonView>
  | Omit<WhoMimicCard, keyof CommonView>
  | Omit<WhoDoodleCard, keyof CommonView>
  | Omit<WhoPassCard, keyof CommonView>
  | Omit<WhoWarpCard, keyof CommonView>
  /** Their texts are not the card's: they come later, or are not the same for everybody. */
  | (Omit<WhoHeroTruthCard, keyof CommonView> & Pick<WhoHeroTruthCard, 'text'>)
  | (Omit<WhoTruthCard, keyof CommonView> & Pick<WhoTruthCard, 'text'>)
  | (Omit<WhoQuipCard, keyof CommonView> & Pick<WhoQuipCard, 'text'>)
  | (Omit<WhoContextCard, keyof CommonView> & Pick<WhoContextCard, 'text'>)
  | (Omit<WhoRemixCard, keyof CommonView> & Pick<WhoRemixCard, 'text'>);
type CommonView = Pick<
  WhoVoteCard,
  'number' | 'total' | 'text' | 'swapped' | 'swapUntil' | 'answered' | 'cancelled' | 'joker' | 'points' | 'jokers' | 'isMatch'
>;

/** A photo and the drawings on it. */
export interface Portrait {
  ownerId: string;
  /** null: there is none, or its owner has left. */
  photo: string | null;
  drawings: readonly { id: string; drawing: Drawing }[];
}

export interface CardModule<Card extends TripCard, Data> {
  type: TripCardType;
  /** Is it about one player? */
  hasHero: boolean;
  withoutJokers?: true;
  /** May this player ask for another question now? Not there: everybody may. The time and "once a trip" are the trip's. */
  maySwap?(data: Data, playerId: string): boolean;
  begin(card: Card, heroId: string | null, playerIds: readonly string[]): Data;
  /** What the room has seen of it, if that is not known from the start: ids to remember. */
  shownIds?(data: Data): readonly string[];
  /** Time to answer at the usual pace. */
  seconds(data: Data): number;
  /** Whose answers it waits for. */
  waitsFor(data: Data): readonly string[];
  hasAnswered(data: Data, playerId: string): boolean;
  /** Without this player's answer the card means nothing; null: there is no such player. */
  cannotDoWithout(data: Data): string | null;
  /** `answer` is as the phone sent it: anything. null: it can't be an answer here. */
  submit(data: Data, playerId: string, answer: unknown): Data | null;
  /** Cards where players write (writing.ts): or draw (drawing.ts): what there is so far, `texts` as the phone sent it. null: it can't be that. */
  draft?(data: Data, playerId: string, texts: unknown): Data | null;
  /** Cards where players take photos: a new one, by its id. null: it is not wanted now. */
  takePhoto?(data: Data, playerId: string, photoId: string): Data | null;
  /** Ids of the photos it still needs: the others are deleted, and all of them with the card. */
  photos?(data: Data): readonly string[];
  /** Cards where players draw or change a face: what the view has told only the id of. null: this player may see no such drawing now. */
  drawing?(data: Data, id: string, playerId: string): Artwork | null;
  /** Does answering take the players out of the page now? Then a lost connection is no reason not to wait for them. */
  isAway?(data: Data): boolean;
  /** The answers are over: what was typed but not sent counts now. */
  endStep?(data: Data): Data;
  /**
   * Only cards with several steps have it. Is there something to show now, or answers to
   * wait for? `score`, `facts` and `happenings` are asked at every reveal, for what is on it.
   */
  isShown?(data: Data): boolean;
  /** After a reveal; null: that was the last one. */
  goOn?(data: Data): Data | null;
  playerLeft(data: Data, playerId: string): Data | 'cancelled';
  /** Whom the answers have chosen, more than one if equal: the story may go on about them. */
  leaders(data: Data): readonly string[];
  /** Who gets what, rounded; without jokers and other multipliers, which are the trip's. */
  score(data: Data): Points;
  /** What it tells about the players: the titles are given for it. */
  facts(data: Data): Readonly<Record<string, CardFacts>>;
  /** Cards where the players guess something true about one of them: who was right. Asked like `facts`. */
  guessed?(data: Data): readonly Guess[];
  /** The last card of a trip: what of it stays for the results. */
  keepsakes?(data: Data): readonly Portrait[];
  /** What the narrator may speak of, the rarest first; `anonymous`: nobody may be told who voted how. */
  happenings(data: Data, nameOf: (id: string) => string, anonymous: boolean): readonly Happening[];
  /** Cards of "in sync": have the two given the same answer? Asked when the answers are over. */
  matched?(data: Data): boolean;
  /** On the reveal: this player says that the two answers mean the same. null: there is nothing to say it about. */
  sayIsSame?(data: Data, playerId: string): Data | null;
  /** `revealed`: false while they answer, then nothing of the others' answers may be in it. */
  view(card: Card, data: Data, playerId: string | null, revealed: boolean): CardView;
}

export function without<T>(record: Readonly<Record<string, T>>, key: string): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));
}
