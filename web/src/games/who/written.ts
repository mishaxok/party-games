import type { WhoCard, WhoHeroCard, WhoVoteCard } from '@party/shared';

/** Cards where players write something; the others are answered by pressing a button. */
export const isWritten = (card: WhoCard): card is Exclude<WhoCard, WhoVoteCard | WhoHeroCard> => card.type !== 'vote' && card.type !== 'hero';
