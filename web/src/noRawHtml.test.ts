// Players' text (names, packs, later questions and answers) is shown by React, which escapes it.
// The ways around that are banned in the site's code: this test fails if one appears.
import { describe, expect, it } from 'vitest';

// Every source file of the site, as text (Vite reads them at build time of the test).
const sources = import.meta.glob<string>(['./**/*.{ts,tsx}', '!./**/*.test.{ts,tsx}'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** Ways to turn a string into HTML or code. Split so this file doesn't match itself. */
const BANNED = [
  'dangerously' + 'SetInnerHTML',
  '.inner' + 'HTML',
  '.outer' + 'HTML',
  'insertAdjacent' + 'HTML',
  'document.' + 'write',
  'createContextual' + 'Fragment',
  'e' + 'val(',
  'new ' + 'Function(',
];

describe('no raw HTML in the site', () => {
  it('reads the site sources', () => {
    expect(Object.keys(sources)).toContain('./room/RoomApp.tsx');
    expect(Object.keys(sources).length).toBeGreaterThan(20);
  });

  it('never builds HTML or code from strings', () => {
    const found = Object.entries(sources).flatMap(([file, text]) =>
      BANNED.filter((word) => text.includes(word)).map((word) => `${file}: ${word}`),
    );
    expect(found).toEqual([]);
  });
});
