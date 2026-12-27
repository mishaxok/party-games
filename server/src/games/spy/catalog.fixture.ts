// Small catalog and helpers for tests (not part of the build).
import { newPlayer, type Player } from '../../core/rooms.js';
import type { SpyCatalog } from './content.js';

/** A connected player with a predictable token: "token-<id>". */
export function player(id: string, name: string): Player {
  return newPlayer(id, name, `token-${id}`);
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
