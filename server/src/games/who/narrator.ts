// What the narrator says and when: one line after a result or none at all. Pure: chance comes in `random`.
import type { WhoTableRow } from '@party/shared';
import type { LineEvent, WhoContent } from './content.js';
import type { Points } from './scoring.js';

type Lines = WhoContent['lines'];

/** Something worth a line. `name`: whom it may name; null: the line has to do without. */
export interface Happening {
  event: LineEvent;
  name: string | null;
}

/** The first of the happenings that still has a line not said on this trip; null: silence. */
export function lineFor(
  lines: Lines,
  happenings: readonly Happening[],
  said: readonly string[],
  random: () => number,
): { template: string; text: string } | null {
  for (const { event, name } of happenings) {
    const fresh = lines[event].filter((line) => !said.includes(line) && (name !== null || !line.includes('{name}')));
    const template = fresh[Math.floor(random() * fresh.length)];
    if (template !== undefined) return { template, text: template.replaceAll('{name}', () => name ?? '') };
  }
  return null;
}

/** Fewer answers than this say nothing about the company. */
const ENOUGH = { votes: 3, guesses: 2 } as const;

export function voteHappenings(votes: Readonly<Record<string, string>>, nameOf: (id: string) => string, anonymous: boolean): Happening[] {
  const named = Object.values(votes);
  const different = new Set(named).size;
  const happenings: Happening[] = [];
  if (named.length >= ENOUGH.votes && different === 1) happenings.push({ event: 'vote_unanimous', name: nameOf(named[0]!) });
  if (named.length >= ENOUGH.votes && different === named.length) happenings.push({ event: 'vote_split', name: null });
  // Two of them, and it would be unfair to name one.
  const selves = Object.keys(votes).filter((id) => votes[id] === id);
  if (!anonymous && selves.length === 1) happenings.push({ event: 'vote_self', name: nameOf(selves[0]!) });
  return happenings;
}

export function heroHappenings(right: number, guesses: number, heroName: string): Happening[] {
  if (guesses < ENOUGH.guesses) return [];
  if (right === 0) return [{ event: 'hero_none_right', name: heroName }];
  return right === guesses ? [{ event: 'hero_all_right', name: heroName }] : [];
}

/** Not on a trip with anonymous votes: there nobody is told about jokers. */
export function jokerHappenings(points: Points, jokers: readonly string[], nameOf: (id: string) => string): Happening[] {
  const won = jokers.filter((id) => (points[id] ?? 0) > 0);
  const lost: Happening[] = won.length < jokers.length ? [{ event: 'joker_lost', name: null }] : [];
  // Several have won: a line without a name.
  return won.length > 0 ? [...lost, { event: 'joker_win', name: won.length === 1 ? nameOf(won[0]!) : null }] : lost;
}

/** After a stop. The first table has nobody to compare with. */
export function tableHappenings(table: readonly WhoTableRow[], lastPlaceSaid: boolean): Happening[] {
  const [first, second] = table;
  if (!first || !second || first.before === null) return [];
  if (second.place > 1 && first.before > 1) return [{ event: 'new_leader', name: first.name }];
  const last = table.at(-1)!;
  const alone = table.filter(({ place }) => place === last.place).length === 1;
  // Once a trip: twice would be teasing.
  return alone && !lastPlaceSaid ? [{ event: 'last_place', name: last.name }] : [];
}

/** "There is only one first place": only if there is. */
export function endHappenings(table: readonly WhoTableRow[]): Happening[] {
  const first = table.filter(({ place, points }) => place === 1 && points > 0);
  return [{ event: 'game_end', name: first.length === 1 ? first[0]!.name : null }];
}

/** In the lobby: one line for one player, another for two, the first one when there are enough to go. */
export const lobbyLine = ({ lobby }: Lines, players: number): string => lobby[players] ?? lobby[0]!;
