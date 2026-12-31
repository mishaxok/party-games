// Who knows whom: guesses about one another on a trip, for the statistics of a company. No answers in it.

export interface Guess {
  guesserId: string;
  /** Whom it was about. */
  aboutId: string;
  isRight: boolean;
}

/** All the guesses of one player about another. */
export interface Knowing {
  guesserId: string;
  aboutId: string;
  guesses: number;
  guessed: number;
}

export function addGuesses(known: readonly Knowing[], guesses: readonly Guess[]): readonly Knowing[] {
  const sum = [...known];
  for (const { guesserId, aboutId, isRight } of guesses) {
    const at = sum.findIndex((pair) => pair.guesserId === guesserId && pair.aboutId === aboutId);
    const pair = sum[at] ?? { guesserId, aboutId, guesses: 0, guessed: 0 };
    const more = { ...pair, guesses: pair.guesses + 1, guessed: pair.guessed + (isRight ? 1 : 0) };
    if (at === -1) sum.push(more);
    else sum[at] = more;
  }
  return sum;
}
