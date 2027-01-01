import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkTranslation, checkWhoContent, loadWhoContents, whoContentFile } from './content.js';
import { questionsFile, questionsText } from './questions.js';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const file = readFileSync(whoContentFile(`${root}content`, 'ru'), 'utf8');

/** The real content, to be spoilt: loosely typed on purpose. */
type Loose = any;
const copy = (): Loose => JSON.parse(file);
const cardOf = (data: Loose, id: string) => data.stops.flatMap((stop: Loose) => stop.cards).find((card: Loose) => card.id === id);

function problemsOf(spoil: (data: Loose) => void): string[] {
  const data = copy();
  spoil(data);
  const result = checkWhoContent(data);
  return result.ok ? [] : result.problems;
}

describe('content/who', () => {
  it('is right in every language, and docs/QUESTIONS*.md are made from it', () => {
    for (const content of Object.values(loadWhoContents(`${root}content`))) {
      expect(questionsText(content)).toBe(readFileSync(root + questionsFile(content.lang), 'utf8'));
    }
  });
});

describe('a mistake in the content is named, with its card', () => {
  const HERO = 'night-train.hero.1';
  const TRUTH = 'night-train.truthHero.1';
  it.each<[string, (data: Loose) => void, string]>([
    ['an id twice', (d) => (d.stops[0].cards[1].id = 'night-train.vote.1'), 'night-train.vote.1: this id is taken'],
    ['an id of another stop', (d) => (d.stops[0].cards[0].id = 'forest.vote.99'), 'forest.vote.99: the id must be night-train.vote.<number>'],
    ['an id of another type', (d) => (cardOf(d, HERO).id = 'night-train.vote.99'), 'night-train.vote.99: the id must be night-train.hero.<number>'],
    ['a fact with a strange id', (d) => (d.facts[0].id = 'emu'), 'emu: the id must be fact.<number>'],
    ['a level below the stop', (d) => (cardOf(d, 'party.vote.1').level = 1), "party.vote.1: level 1 is lower than its stop's 2"],
    ['no such level', (d) => (cardOf(d, HERO).level = 3), `${HERO} level: must be 0, 1 or 2`],
    ['a long question', (d) => (cardOf(d, HERO).text = `{hero} ${'а'.repeat(120)}`), `${HERO} text: longer than 120 characters`],
    ['a long option', (d) => (cardOf(d, HERO).options[2] = 'а'.repeat(46)), `${HERO} options.2: longer than 45 characters`],
    ['an empty text', (d) => (d.triples[0].text = ''), 'triple.1 text: empty, or has spaces around it'],
    ['three options', (d) => cardOf(d, HERO).options.pop(), `${HERO} options: must be exactly 4`],
    ['the same option twice', (d) => (cardOf(d, HERO).options[1] = cardOf(d, HERO).options[0].toUpperCase()), `${HERO} options: two of them are the same`],
    ['pictures not marked', (d) => delete cardOf(d, 'night-train.hero.3').optionsKind, 'night-train.hero.3 options: pictures need "optionsKind": "emoji", words must not have it'],
    ['words marked as pictures', (d) => (cardOf(d, HERO).optionsKind = 'emoji'), `${HERO} options: pictures need "optionsKind": "emoji", words must not have it`],
    ['no hero', (d) => (cardOf(d, HERO).text = 'Что делает герой?'), `${HERO} text: {hero} must be there 1 times, not 0`],
    ['two heroes', (d) => (cardOf(d, HERO).text = '{hero} и {hero}'), `${HERO} text: {hero} must be there 1 times, not 2`],
    ['a hero where there is none', (d) => (cardOf(d, 'night-train.vote.1').text = 'Кто из нас {hero}?'), "night-train.vote.1 text: {hero} doesn't belong here"],
    ['a broken placeholder', (d) => (cardOf(d, HERO).text = '{hero} и {hero'), `${HERO} text: a stray { or }`],
    ['no gap', (d) => (cardOf(d, 'night-train.quip.1').text = 'Проводница молчит'), 'night-train.quip.1 text: must have exactly one gap ___'],
    ['a gap of a wrong length', (d) => (d.facts[0].text = 'Против ____'), 'fact.1 text: must have exactly one gap ___'],
    ['a gap in a vote', (d) => (cardOf(d, 'night-train.vote.1').text = 'Кто ___?'), 'night-train.vote.1 text: a gap ___ is not for this card'],
    ['two decoys', (d) => cardOf(d, TRUTH).decoys.splice(2), `${TRUTH} decoys: needs at least 3`],
    ['the truth among the decoys', (d) => (d.facts[0].decoys[1] = 'Страусов  эму'), 'fact.1 decoys.1: is the truth'],
    ['a decoy that is accepted as the truth', (d) => (d.facts[0].decoys[2] = 'Эму'), 'fact.1 decoys.2: is the truth'],
    ['a source that is not a link', (d) => (d.facts[0].source = 'National Geographic'), 'fact.1 source: must be an https link'],
    ['an unknown topic', (d) => (d.facts[0].topic = 'magic'), 'fact.1: no topic "magic"'],
    ['the winner without a condition', (d) => delete d.stops[0].intros[2].needs, "night-train intros.2.text: {lastWinner} doesn't belong here"],
  ])('%s', (_, spoil, problem) => {
    expect(problemsOf(spoil)).toContain(problem);
  });

  it.each<[string, (data: Loose) => void, RegExp]>([
    ['no hint', (d) => delete cardOf(d, TRUTH).hint, /^night-train\.truthHero\.1 hint: /],
    ['no source', (d) => delete d.facts[0].source, /^fact\.1 source: /],
    ['a misspelt field', (d) => (cardOf(d, HERO).optionKind = 'emoji'), /^night-train\.hero\.1: .*optionKind/],
    ['an unknown theme', (d) => (d.stops[0].theme = 'space'), /^night-train theme: /],
    ['a word for a face', (d) => (d.mimic[0].emoji = 'smile'), /^mimic\.1 emoji: must be a picture/],
    ['a drawing of nobody', (d) => (d.doodle[0].text = 'В отпуске'), /^doodle\.1 text: \{hero\} must be there 1 times/],
    ['an event without lines', (d) => delete d.lines.game_end, /^lines\.game_end: /],
    ['an unknown event', (d) => (d.lines.game_over = ['Всё.']), /^lines: .*game_over/],
  ])('%s', (_, spoil, problem) => {
    expect(problemsOf(spoil)).toContainEqual(expect.stringMatching(problem));
  });

  it('several mistakes at once are all named; anything else than the content is refused', () => {
    const problems = problemsOf((d) => {
      d.facts[0].source = '';
      d.triples[3].text = '';
    });
    expect(problems.map((problem) => problem.split(' ')[0]).sort()).toEqual(['fact.1', 'triple.4']);
    for (const data of [null, [], 'text', {}]) expect(checkWhoContent(data).ok).toBe(false);
  });

  it.each<[string, (data: Loose) => void, string]>([
    ['a card is missing', (d) => d.stops[0].cards.pop(), 'night-train'],
    ['another level', (d) => (cardOf(d, HERO).level = 1), HERO],
    ['other pictures', (d) => (cardOf(d, 'night-train.hero.3').options[0] = '🐸'), 'night-train.hero.3'],
    ['another source', (d) => (d.facts[0].source = 'https://example.com'), 'fact.1'],
    ['a question less', (d) => d.sync.pop(), 'sync'],
    ['another face', (d) => (d.mimic[0].emoji = '🐸'), 'mimic'],
    ['a line less', (d) => d.lines.lobby.pop(), 'lines.lobby'],
    ['another silent line', (d) => (d.silentOn.sync = [d.lines.lobby[0]]), 'silentOn.sync'],
  ])('a translation is the same but for the texts: %s', (_, spoil, id) => {
    const { ru, uk, en } = loadWhoContents(`${root}content`);
    const spoilt = structuredClone(uk);
    spoil(spoilt);
    for (const translated of [uk, en]) expect(checkTranslation(ru, translated)).toEqual([]);
    expect(checkTranslation(ru, spoilt)).toContain(`${id}: not as in the Russian file`);
  });

  it('names a text left untranslated, with the name of the file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'who-'));
    try {
      mkdirSync(join(dir, 'who'));
      writeFileSync(whoContentFile(dir, 'ru'), file);
      writeFileSync(whoContentFile(dir, 'uk'), JSON.stringify({ ...copy(), lang: 'uk' }));
      expect(() => loadWhoContents(dir)).toThrow(/content\.uk\.json:\n[^]*letters of another language/);
      writeFileSync(whoContentFile(dir, 'uk'), file);
      expect(() => loadWhoContents(dir)).toThrow(/content\.uk\.json:\n {2}lang: must be "uk"/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('stops the server with the name of the file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'who-'));
    try {
      expect(() => loadWhoContents(dir)).toThrow(/content\.ru\.json/);
      mkdirSync(join(dir, 'who'));
      writeFileSync(whoContentFile(dir, 'ru'), '{');
      expect(() => loadWhoContents(dir)).toThrow(/content\.ru\.json/);
      const data = copy();
      data.facts[0].source = '';
      writeFileSync(whoContentFile(dir, 'ru'), JSON.stringify(data));
      expect(() => loadWhoContents(dir)).toThrow(/content\.ru\.json:\n {2}fact\.1 source: must be an https link/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
