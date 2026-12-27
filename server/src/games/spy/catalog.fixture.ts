// Small catalog and helpers for tests (not part of the build).
import { addPlayer, newPlayer, removePlayer, type Player } from '../../core/rooms.js';
import type { SpyCatalog } from './content.js';
import { playerLeft } from './game.js';
import { spyEntry, withGame, withRound, type Round, type SpyRoom } from './rooms.js';

/** A connected player with a predictable token: "token-<id>". */
export function player(id: string, name: string): Player {
  return newPlayer(id, name, `token-${id}`);
}

/** A player comes into the room, as the socket does it: the core asks the game first. */
export function join(room: SpyRoom, newcomer: Player, isOwner = false) {
  return addPlayer(room, newcomer, spyEntry(room), isOwner);
}

/** A player leaves, as the socket does it: the core takes them out, then the game decides about the round. */
export function leave(room: SpyRoom, playerId: string): SpyRoom | null {
  const without = removePlayer(room, playerId);
  return without && playerLeft(without, playerId);
}

/** The room in the middle of its first round. */
export function inRound(room: SpyRoom, round: Round): SpyRoom {
  return withRound(withGame(room, { memory: { ...room.game.memory, roundNumber: 1 } }), round);
}

const roles = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7'];

export const testCatalog: SpyCatalog = {
  sets: [
    {
      id: 'alpha',
      name: 'Альфа',
      locations: [
        { name: 'A1', roles, category: 'Альфа' },
        { name: 'A2', roles, category: 'Двойка' },
      ],
    },
    { id: 'beta', name: 'Бета', locations: [{ name: 'B1', roles, category: 'Бета' }] },
    { id: 'gamma', name: 'Гамма', locations: [{ name: 'G1', roles, category: 'Гамма' }] },
  ],
  wordSets: [
    {
      id: 'fruit',
      name: 'Фрукты',
      words: [
        { text: 'Яблоко', category: 'Фрукты' },
        { text: 'Ёлочная груша', category: 'Фрукты' },
        { text: 'Слива', category: 'Сад' },
      ],
    },
    { id: 'tools', name: 'Инструменты', words: [{ text: 'Молоток', category: 'Инструменты' }] },
  ],
};
