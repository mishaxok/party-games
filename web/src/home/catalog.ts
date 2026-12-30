// What the home page says about each game. A new game is one more entry here, its texts and its scene (scenes.tsx):
// the types ask for it as soon as it is in GAMES.
import { minPlayersOf, ROUND_MINUTES_OPTIONS, SPY, WHO, WHO_PROGRAMS, type GameId } from '@party/shared';
import type { WhoTexts } from '../games/who/texts';
import type { HomeTexts } from './texts';

export interface GameCard {
  line: string;
  players: string;
  time: string;
  /** What there is to choose from in the game. */
  inside: string[];
  note?: string;
}

const spyMinutes = [Math.min(...ROUND_MINUTES_OPTIONS), Math.max(...ROUND_MINUTES_OPTIONS)] as const;
/** From the shortest evening of jokes to a long trip (docs/SPEC-who.md, 4.3 and 6). */
const whoMinutes = [7, 30] as const;
const whoMinPlayers = Math.min(...WHO_PROGRAMS.map(minPlayersOf));

/** The names of the programs are the game's own, so the two never differ. */
export const CATALOG: Record<GameId, (t: HomeTexts, who: WhoTexts) => GameCard> = {
  spy: (t) => ({
    line: t.spy.line,
    players: t.players(SPY.minPlayers, SPY.maxPlayers),
    time: t.spy.time(...spyMinutes),
    inside: t.spy.inside,
  }),
  who: (t, { settings: { programs } }) => ({
    line: t.who.line,
    players: t.players(whoMinPlayers, WHO.maxPlayers),
    time: t.who.time(...whoMinutes),
    inside: WHO_PROGRAMS.map((program) => programs[program]),
    note: t.who.forTwo(WHO_PROGRAMS.filter((program) => minPlayersOf(program) === 2).map((program) => programs[program])),
  }),
};
