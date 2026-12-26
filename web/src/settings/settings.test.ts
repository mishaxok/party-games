import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, parseSettings, resolveScheme, startSettings, changeSettings, getLang, getSettings } from './settings';

describe('saved settings', () => {
  it('reads what was saved', () => {
    expect(parseSettings('{"theme":"newyear","scheme":"dark","lang":"uk"}')).toEqual({
      theme: 'newyear',
      scheme: 'dark',
      lang: 'uk',
    });
  });

  it('settings saved before there were languages: the phone decides', () => {
    expect(parseSettings('{"theme":"ocean","scheme":"dark"}').lang).toBeNull();
  });

  it.each([null, '', 'not json', 'null', '5', '[]', '{"theme":"pink","scheme":7,"lang":"de"}'])('%j → the defaults', (raw) => {
    expect(parseSettings(raw)).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps the good field when the other one is broken', () => {
    expect(parseSettings('{"theme":"ocean","scheme":"?"}')).toEqual({ theme: 'ocean', scheme: 'auto', lang: null });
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
    expect(dataset).toEqual({ theme: 'violet', scheme: 'light' });
    changeSettings({ theme: 'newyear', scheme: 'dark', lang: 'en' });
    expect(getLang()).toBe('en');
    expect(dataset).toEqual({ theme: 'newyear', scheme: 'dark' });
    expect(getSettings()).toEqual({ theme: 'newyear', scheme: 'dark', lang: 'en' });
  });
});
