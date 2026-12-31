import { describe, expect, it } from 'vitest';
import { contents } from './table.fixture.js';
import { cleanText, isSameAnswer, isSameText, normalizeForDisplay } from './text.js';

describe('cleaning what a player has written', () => {
  it('makes one line of it, without spare spaces and invisible marks', () => {
    expect(cleanText('  кот \n\t и   пёс ', 40)).toBe('кот и пёс');
    expect(cleanText('к\u200bот\u202e', 40)).toBe('кот');
    expect(cleanText('и\u0306од', 4)).toBe('йод'); // й of two characters, as some keyboards write it
    expect(cleanText('👨‍👩‍👧', 40)).toBe('👨‍👩‍👧');
  });

  it('nothing to see is no text', () => {
    for (const empty of ['', '   ', '\n', '\u200b\ufeff', '\u200d']) expect(cleanText(empty, 40), JSON.stringify(empty)).toBe('');
  });

  it('refuses what is too long or not a text', () => {
    expect(cleanText('я'.repeat(40), 40)).toHaveLength(40);
    expect(cleanText('я'.repeat(41), 40)).toBeNull();
    expect(cleanText(' '.repeat(5000), 40)).toBeNull();
    for (const other of [null, undefined, 1, {}, ['кот']]) expect(cleanText(other, 40)).toBeNull();
  });

  it('leaves tags alone: they are only letters', () => {
    expect(cleanText('<b>кот</b>', 40)).toBe('<b>кот</b>');
  });
});

describe('one look for the truth and the lies', () => {
  it.each([
    ['Млечному Пути', 'млечному пути'],
    ['В холодильнике', 'в холодильнике'],
    ['ВСЁ', 'всё'],
    ['ВСЁ СРАЗУ', 'всё сразу'],
    ['налоги в США', 'налоги в США'],
    ['Я и кот', 'я и кот'],
    ['  кенгуру.  ', 'кенгуру'],
    ['ну...', 'ну...'],
    ['«кенгуру»', 'кенгуру'],
    ['"Кенгуру."', 'кенгуру'],
    ['„Кенгуру“.', 'кенгуру'],
    ['слово «созвонимся»', 'слово «созвонимся»'],
    ['«да» или «нет»', '«да» или «нет»'],
    ['"да" или "нет"', '"да" или "нет"'],
    ['«фильм «Титаник»»', 'фильм «титаник»'],
    ['два   кота', 'два кота'],
    ['...', '...'],
    ['«»', '«»'],
    ['.', '.'],
    ['🍕', '🍕'],
    ["п'ять", 'п’ять'],
    ['пʼять', 'п’ять'],
    ["don't", 'don’t'],
  ])('%s → %s', (written, shown) => {
    expect(normalizeForDisplay(written)).toBe(shown);
  });

  it('changes nothing the second time', () => {
    for (const { truth, decoys } of Object.values(contents).flatMap(({ facts }) => facts)) {
      for (const text of [truth, ...decoys]) {
        const once = normalizeForDisplay(text);
        expect(once).not.toBe('');
        expect(normalizeForDisplay(once)).toBe(once);
      }
    }
  });
});

describe('equal answers', () => {
  it.each([
    ['Ёлка!', 'елка'],
    ['Нью-Йорк', 'нью йорк'],
    ['«Кот», конечно', 'кот конечно'],
  ])('%s = %s, in jokes too', (a, b) => {
    expect(isSameText(a, b)).toBe(true);
    expect(isSameAnswer(a, b)).toBe(true);
  });

  it.each([
    ['страусов', 'страусав'],
    ['страусов', 'страусо'],
    ['страусов', 'сстраусов'],
    ['кенгуру', 'кенгурй'],
  ])('%s ~ %s: a typo, but not in a joke', (a, b) => {
    expect(isSameAnswer(a, b)).toBe(true);
    expect(isSameAnswer(b, a)).toBe(true);
    expect(isSameText(a, b)).toBe(false);
  });

  it.each([
    ['коты', 'кота'], // too short for a typo
    ['котик', 'коти'],
    ['страусов', 'страуса'],
    ['страусов', 'сртаусов'],
    ['в 1932 году', 'в 1933 году'],
    ['100 котов', '1000 котов'],
    ['!!!', '???'],
    ['🍕', '🔥'],
  ])('%s ≠ %s', (a, b) => {
    expect(isSameAnswer(a, b)).toBe(false);
    expect(isSameAnswer(b, a)).toBe(false);
  });

  it('no ready-made lie would be taken for the truth or for another lie', () => {
    for (const { id, truth, accept, decoys } of Object.values(contents).flatMap(({ facts }) => facts)) {
      for (const [i, lie] of decoys.entries()) {
        for (const other of [truth, ...accept, ...decoys.slice(0, i)]) expect(isSameAnswer(lie, other), `${id}: ${lie} = ${other}`).toBe(false);
      }
    }
  });
});
