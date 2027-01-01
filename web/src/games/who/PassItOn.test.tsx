import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { WHO_PASSES, type WhoPassCard, type WhoPortrait } from '@party/shared';
import { PhotoAlbum } from '../../photos/PhotoAlbum';
import { Keepsakes, PassStep } from './PassItOn';
import { CardReveal } from './Reveal';
import { en } from './texts/en';
import { ru } from './texts/ru';
import { uk } from './texts/uk';

vi.mock('../../i18n', () => ({ useLang: () => 'ru', useT: () => ({}) })); // the real one can't render without a browser
vi.mock('../../room/socket', () => ({})); // the real one connects as soon as it is imported

const names = { ann: 'Аня', bob: 'Боб' };
const plain = (ownerId: string): WhoPortrait => ({ ownerId, photo: null, drawings: [] });
const card = (patch: Partial<WhoPassCard>): WhoPassCard => ({
  type: 'passItOn', number: 1, total: 1, text: '', points: null, jokers: null, joker: null, swapUntil: null, swapped: false, cancelled: false, isMatch: null,
  answered: { count: 0, total: 2 }, stage: 'voting', pass: 'hat', selfie: null, portrait: null, entry: null, portraits: null, own: null, canVote: false, mine: null, outcome: null, ...patch,
});
const inAlbum = (children: React.ReactNode) =>
  renderToStaticMarkup(<PhotoAlbum session={{ code: 'ABCD', playerId: 'ann', sessionToken: 'secret' }}>{children}</PhotoAlbum>);
const show = (patch: Partial<WhoPassCard>) =>
  inAlbum(<PassStep card={card(patch)} names={names} step={{ id: '1-2', kind: 'choice', endsAt: null, durationMs: null, nextForAllAt: null }} connected line={null} />);

it('one votes for any portrait but the one with one’s own drawing', () => {
  const html = show({ portraits: [plain('ann'), plain('bob')], own: 1, canVote: true });
  const buttons = html.match(/<button.*?<\/button>/g)!;
  expect(buttons).toHaveLength(2);
  expect(buttons[0]).not.toContain('disabled');
  expect(buttons[1]).toContain('disabled');
  expect(buttons[1]).toContain(ru.passItOn.yours);
});

it('says when there was nothing to choose from', () => {
  expect(inAlbum(<CardReveal card={card({ pass: null, portraits: [] })} names={names} playerId="ann" />)).toContain(ru.passItOn.nothing);
});

it('a portrait of somebody who has left has no name', () => {
  const html = inAlbum(<Keepsakes portraits={[plain('ann'), plain('gone')]} names={names} />);
  expect(html).toContain('Портрет: Аня');
  expect(html).not.toContain('undefined');
});

it('every pass has its words in every language', () => {
  for (const { passItOn } of [ru, uk, en]) {
    expect(new Set(WHO_PASSES.flatMap((pass) => [passItOn.tasks[pass], passItOn.best[pass]])).size).toBe(WHO_PASSES.length * 2);
  }
});
