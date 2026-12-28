import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import type { WhoStep, WhoTextEntry } from '@party/shared';
import { TextAnswer } from './TextAnswer';
import { ru } from './texts/ru';

vi.mock('../../i18n', () => ({ useLang: () => 'ru' })); // the real one can't render without a browser
vi.mock('../../room/socket', () => ({})); // the real one connects as soon as it is imported
afterEach(() => vi.unstubAllGlobals());

const step: WhoStep = { id: '1-2', kind: 'choice', endsAt: 60_000, durationMs: 60_000, nextForAllAt: null };
const show = (entry: Partial<WhoTextEntry>, labels?: string[]) =>
  renderToStaticMarkup(
    <TextAnswer entry={{ texts: [''], ready: false, maxLength: 60, ...entry }} step={step} busy={false} connected labels={labels} onSend={() => Promise.resolve(false)} />,
  );
const text = ru.writing;

it('begins with what the server has, and counts the letters', () => {
  const html = show({ texts: ['кот'] });
  expect(html).toContain('>кот</textarea>');
  expect(html).toContain('3/60');
  expect(html).toContain('maxLength="60"');
  expect(html).not.toContain('disabled');
});

it('can be sent only when every field has something in it', () => {
  expect(show({ texts: ['кот', ' '] })).toMatch(/<button[^>]*disabled/);
  expect(show({ texts: ['кот', 'пёс'] })).not.toMatch(/<button[^>]*disabled/);
});

it('a sent answer can be changed, and is shown as text, never as HTML', () => {
  const html = show({ texts: ['<img src=x>'], ready: true });
  expect(html).toContain('&lt;img src=x&gt;');
  expect(html).toContain(text.change);
  expect(html).not.toContain('textarea');
});

it('names the fields', () => {
  expect(show({})).toContain(text.answer);
  expect(show({ texts: ['', ''] })).toContain(text.answerNumber(2));
  expect(show({ texts: ['', ''] }, ['Правда', 'Ложь'])).toContain('Ложь');
});

it('says who will see the texts until the first one is sent from this phone', () => {
  vi.stubGlobal('localStorage', { getItem: () => null });
  expect(show({})).toContain(text.privacy);
  vi.stubGlobal('localStorage', { getItem: () => '1' });
  expect(show({})).not.toContain(text.privacy);
});
