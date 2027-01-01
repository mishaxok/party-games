import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { packPoints, PLAIN_WARP, type Warp } from '@party/shared';
import { StretchPad } from './StretchPad';
import { STRETCH_TOOLS } from './stretch';
import { en } from './texts/en';
import { ru } from './texts/ru';
import { uk } from './texts/uk';

vi.mock('../../i18n', () => ({ useLang: () => 'ru' })); // the real one can't render without a browser
vi.mock('../../room/socket', () => ({})); // the real one connects as soon as it is imported

const changed: Warp = packPoints([{ x: 0.5, y: 0.5 }]) + PLAIN_WARP.slice(4);
const no = () => Promise.resolve(false);
const show = (warp: Warp, { ready = false, connected = true } = {}) =>
  renderToStaticMarkup(
    <StretchPad entry={{ warp, ready }} playerId="ann" photo={null} label="Аня" step={{ id: '1-2', endsAt: null }} busy={false} connected={connected} onDraft={no} onSend={no} />,
  );
const isOff = (html: string, button: string) => new RegExp(`<button[^>]*disabled[^>]*>${button}<`).test(html);

it('a plain face can’t be sent, a changed one can, with a connection', () => {
  for (const button of [ru.writing.ready, ru.warp.reset]) {
    expect(isOff(show(PLAIN_WARP), button)).toBe(true);
    expect(isOff(show(changed), button)).toBe(false);
  }
  expect(isOff(show(changed, { connected: false }), ru.writing.ready)).toBe(true);
  expect(isOff(show(changed, { connected: false }), ru.warp.reset)).toBe(false);
});

it('a sent face is shown without the tools, and can be changed', () => {
  const html = show(changed, { ready: true });
  expect(html).toContain(ru.writing.change);
  expect(html).not.toContain(ru.warp.reset);
});

it('every tool has a name of its own in every language', () => {
  for (const { warp } of [ru, uk, en]) expect(new Set(STRETCH_TOOLS.map((tool) => warp.tools[tool])).size).toBe(STRETCH_TOOLS.length);
});
