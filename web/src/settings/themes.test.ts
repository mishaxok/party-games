import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { THEMES } from './settings';

// Reads the colours out of themes.css and checks that people can read the site in every theme.
const css = readFileSync(new URL('./themes.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The variables of the rules whose selector list has exactly this selector. */
function variables(selector: string): Record<string, string> {
  const found: Record<string, string> = {};
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!selectors!.split(',').some((s) => s.trim() === selector)) continue;
    for (const [, name, value] of body!.matchAll(/--([\w-]+):\s*([^;]+);/g)) found[name!] = value!.trim();
  }
  return found;
}

/** Later ones win, as in CSS: more exact selectors go last. */
function palette(theme: string, scheme: 'light' | 'dark') {
  const all = {
    ...variables(':root'),
    ...variables(`[data-theme='${theme}']`),
    ...variables(`[data-scheme='${scheme}']`),
    ...variables(`[data-theme='${theme}'][data-scheme='${scheme}']`),
  };
  // The browser's own colours; the lightest dark background in use (Safari) is the hardest case.
  const system: Record<string, string> =
    scheme === 'light' ? { Canvas: '#ffffff', CanvasText: '#000000' } : { Canvas: '#1e1e1e', CanvasText: '#ffffff' };
  return (name: string) => rgb(system[all[name]!] ?? all[name]!);
}

type Rgb = [number, number, number];

function rgb(hex: string): Rgb {
  expect(hex).toMatch(/^#[0-9a-f]{6}$/);
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
}

function luminance(color: Rgb): number {
  const [r, g, b] = color.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast: 4.5 is enough for text, 3 for big text and borders. */
function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

const mix = (top: Rgb, bottom: Rgb, share: number) => top.map((v, i) => v * share + bottom[i]! * (1 - share)) as Rgb;

describe.each(THEMES.flatMap((theme) => (['light', 'dark'] as const).map((scheme) => [theme, scheme] as const)))(
  'theme %s, %s',
  (theme, scheme) => {
    const color = palette(theme, scheme);

    it('is readable', () => {
      expect(contrast(color('text'), color('bg')), 'text').toBeGreaterThanOrEqual(7);
      expect(contrast(mix(color('text'), color('bg'), 0.7), color('bg')), '.muted').toBeGreaterThanOrEqual(4.5);
      expect(contrast(color('heading'), color('bg')), 'heading').toBeGreaterThanOrEqual(4.5);
      expect(contrast(color('danger-text'), color('bg')), 'danger text').toBeGreaterThanOrEqual(4.5);
      expect(contrast(color('on-accent'), color('accent')), 'button text').toBeGreaterThanOrEqual(4.5);
      expect(contrast([255, 255, 255], color('danger')), 'danger button text').toBeGreaterThanOrEqual(4.5);
    });

    it('buttons and the card stand out from the page', () => {
      expect(contrast(color('accent'), color('bg')), 'accent').toBeGreaterThanOrEqual(3);
      expect(contrast(color('decor'), color('bg')), 'decor').toBeGreaterThanOrEqual(3);
    });
  },
);
