import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { DRAWING_COLORS, DRAWING_LIMITS, DRAWING_WIDTHS, packPoints, type Drawing, type DrawingLine } from '@party/shared';
import { DrawingPad } from './DrawingPad';
import { en } from './texts/en';
import { ru } from './texts/ru';
import { uk } from './texts/uk';

vi.mock('../../i18n', () => ({ useLang: () => 'ru' })); // the real one can't render without a browser
vi.mock('../../room/socket', () => ({})); // the real one connects as soon as it is imported

const dot: DrawingLine = [0, 0, packPoints([{ x: 0.5, y: 0.5 }])];
const no = () => Promise.resolve(false);
const show = (drawing: Drawing, { ready = false, connected = true } = {}) =>
  renderToStaticMarkup(
    <DrawingPad entry={{ drawing, ready }} playerId="ann" photo={null} label="Аня" step={{ id: '1-2', endsAt: null }} busy={false} connected={connected} onDraft={no} onSend={no} />,
  );
const isOff = (html: string, button: string) => new RegExp(`<button[^>]*disabled[^>]*>${button}<`).test(html);
const text = ru.drawing;

it('an empty drawing can be neither sent nor undone', () => {
  for (const button of [ru.writing.ready, text.undo, text.eraseAll]) {
    expect(isOff(show([]), button)).toBe(true);
    expect(isOff(show([dot]), button)).toBe(false);
  }
});

it('without a connection one can draw, but not send', () => {
  expect(isOff(show([dot], { connected: false }), ru.writing.ready)).toBe(true);
  expect(isOff(show([dot], { connected: false }), text.undo)).toBe(false);
});

it('says when there is no room for more', () => {
  expect(show([dot])).not.toContain(text.full);
  expect(show(Array.from({ length: DRAWING_LIMITS.lines }, () => dot))).toContain(text.full);
});

it('a sent drawing is shown without the tools, and can be changed', () => {
  const html = show([dot], { ready: true });
  expect(html).toContain(ru.writing.change);
  expect(html).not.toContain(text.eraseAll);
});

it('every colour and thickness has a name in every language', () => {
  for (const { drawing } of [ru, uk, en]) {
    expect(new Set(drawing.colors).size).toBe(DRAWING_COLORS.length);
    expect(new Set(drawing.widths).size).toBe(DRAWING_WIDTHS.length);
  }
});
