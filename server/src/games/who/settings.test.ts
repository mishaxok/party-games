import { describe, expect, it } from 'vitest';
import { defaultSettings, restoreSettings } from './settings.js';

describe('the saved settings of a company', () => {
  it('come back as they were', () => {
    const saved = { ...defaultSettings(), program: 'lies', pace: 'calm', final: false, finalCard: 'passItOn', themes: [] };
    expect(restoreSettings(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
  });

  it('without a language are of the time when the questions were only in Russian; a new company takes its host’s', () => {
    const { lang: _, ...old } = defaultSettings();
    expect(restoreSettings(old, 'uk').lang).toBe('ru');
    expect(restoreSettings({ ...old, lang: 'uk' }).lang).toBe('uk');
    expect(restoreSettings(null, 'uk').lang).toBe('uk');
    expect(restoreSettings({ ...old, lang: 'de' }).lang).toBe('ru');
  });

  it('of the time of one final have that one', () => {
    const { finalCard: _, ...old } = defaultSettings();
    expect(restoreSettings(old)).toEqual(defaultSettings());
    expect(restoreSettings({ ...old, finalCard: 'sync' }).finalCard).toBe('twoTruths');
  });

  it('are not trusted: a wrong field is the default one, the others stay', () => {
    const saved = JSON.parse('{"pace":"fast","level":7,"themes":["travel","moon"],"jokes":"yes","old":1,"__proto__":{"length":"long"}}');
    expect(restoreSettings(saved)).toEqual({ ...defaultSettings(), pace: 'fast' });
    for (const junk of [null, undefined, 5, 'fast', [], [1]]) expect(restoreSettings(junk)).toEqual(defaultSettings());
  });
});
