import { describe, expect, it } from 'vitest';
import { GAMES } from '@party/shared';
import { SITE_GAMES } from '../games';
import { en as whoEn } from '../games/who/texts/en';
import { ru as whoRu } from '../games/who/texts/ru';
import { uk as whoUk } from '../games/who/texts/uk';
import { en as siteEn } from '../i18n/en';
import { ru as siteRu } from '../i18n/ru';
import { uk as siteUk } from '../i18n/uk';
import { CATALOG } from './catalog';
import { en } from './texts/en';
import { ru } from './texts/ru';
import { uk } from './texts/uk';

describe.each([
  { lang: 'ru', site: siteRu, home: ru, who: whoRu },
  { lang: 'uk', site: siteUk, home: uk, who: whoUk },
  { lang: 'en', site: siteEn, home: en, who: whoEn },
])('the catalogue in $lang', ({ site, home, who }) => {
  it.each(GAMES.map((game) => game.id))('has a card for %s', (id) => {
    const { line, players, time, inside } = CATALOG[id](home, who);
    for (const text of [SITE_GAMES[id].name(site), line, players, time, ...inside]) expect(text.trim()).not.toBe('');
    expect(inside.length).toBeGreaterThan(0);
  });
});

it('says how many can play and for how long', () => {
  expect(CATALOG.spy(ru, whoRu)).toMatchObject({ players: '3–10 игроков', time: 'раунд 6–10 минут' });
  expect(CATALOG.who(ru, whoRu)).toMatchObject({
    players: '2–10 игроков',
    time: '7–30 минут',
    inside: ['Поездка', 'Вечер шуток', 'Враньё про мир', 'Враньё про нас', 'Синхрон'],
    note: 'Вдвоём: «Враньё про мир» и «Синхрон»',
  });
});
