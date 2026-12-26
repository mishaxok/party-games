import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, parseSettings, resolveScheme, startSettings, changeSettings, getLang, getSettings } from './settings';

describe('saved settings', () => {
  it('reads what was saved', () => {
    expect(parseSettings('{"theme":"newyear","scheme":"dark","font":"hand","size":"large","sound":true,"vibration":false,"lang":"uk"}')).toEqual({
      theme: 'newyear',
      scheme: 'dark',
      font: 'hand',
      size: 'large',
      sound: true,
      vibration: false,
      lang: 'uk',
    });
  });

  it('settings saved before there were languages and fonts: the phone decides', () => {
    const old = parseSettings('{"theme":"ocean","scheme":"dark"}');
    expect(old).toEqual({ ...DEFAULT_SETTINGS, theme: 'ocean', scheme: 'dark' });
    expect(old.lang).toBeNull();
  });

  it.each([null, '', 'not json', 'null', '5', '[]', '{"theme":"pink","scheme":7,"font":"comic","size":2,"sound":"no","vibration":0,"lang":"de"}'])('%j → the defaults', (raw) => {
    expect(parseSettings(raw)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings(raw).sound).toBe(false); // silent until switched on
  });

  it('keeps the good field when the other one is broken', () => {
    expect(parseSettings('{"theme":"ocean","scheme":"?"}')).toEqual({ ...DEFAULT_SETTINGS, theme: 'ocean' });
  });
});

it('auto follows the phone, a chosen background does not', () => {
  expect(resolveScheme('auto', true)).toBe('dark');
  expect(resolveScheme('auto', false)).toBe('light');
  expect(resolveScheme('light', true)).toBe('light');
  expect(resolveScheme('dark', false)).toBe('dark');
});

describe('without localStorage (private mode)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('starts with the defaults, and a choice still works', () => {
    const denied = () => {
      throw new Error('denied');
    };
    const dataset: Record<string, string> = {};
    vi.stubGlobal('localStorage', { getItem: denied, setItem: denied });
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }), addEventListener: () => {} });
    vi.stubGlobal('document', { documentElement: { dataset }, querySelector: () => null });
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }));

    startSettings();
    expect(dataset).toEqual({ theme: 'violet', scheme: 'light', font: 'system', size: 'normal' });
    const chosen = { theme: 'newyear', scheme: 'dark', font: 'pixel', size: 'huge', sound: true, vibration: false, lang: 'en' } as const;
    changeSettings(chosen);
    expect(getLang()).toBe('en');
    expect(dataset).toEqual({ theme: 'newyear', scheme: 'dark', font: 'pixel', size: 'huge' });
    expect(getSettings()).toEqual(chosen);
  });
});
