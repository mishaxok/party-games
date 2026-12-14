// Small catalog for tests (not part of the build).
import type { LocationCatalog } from './content.js';

const roles = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7'];

export const testCatalog: LocationCatalog = {
  sets: [
    { id: 'alpha', name: 'Альфа', locations: [{ name: 'A1', roles }, { name: 'A2', roles }] },
    { id: 'beta', name: 'Бета', locations: [{ name: 'B1', roles }] },
    { id: 'gamma', name: 'Гамма', locations: [{ name: 'G1', roles }] },
  ],
};
