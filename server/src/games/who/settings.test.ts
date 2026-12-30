import { describe, expect, it } from 'vitest';
import { defaultSettings, restoreSettings } from './settings.js';

describe('the saved settings of a company', () => {
  it('come back as they were', () => {
    const saved = { ...defaultSettings(), program: 'lies', pace: 'calm', final: false, themes: [] };
    expect(restoreSettings(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
  });

  it('are not trusted: a wrong field is the default one, the others stay', () => {
    const saved = JSON.parse('{"pace":"fast","level":7,"themes":["travel","moon"],"jokes":"yes","old":1,"__proto__":{"length":"long"}}');
    expect(restoreSettings(saved)).toEqual({ ...defaultSettings(), pace: 'fast' });
    for (const junk of [null, undefined, 5, 'fast', [], [1]]) expect(restoreSettings(junk)).toEqual(defaultSettings());
  });
});
