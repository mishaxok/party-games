// The texts of the game: content/who/content.<lang>.json, read only here. The site never gets the files,
// a player sees a card when it is played. The rules of the texts are in docs/SPEC-who.md, section 10.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MIN_CONTEXT_LEVEL, textKey, WHO_LANGS, WHO_LEVELS, WHO_THEMES, type WhoLang } from '@party/shared';
import { z } from 'zod';

export const MAX_QUESTION_LENGTH = 120;
export const MAX_OPTION_LENGTH = 45;
export const HERO_OPTIONS = 4;
export const MIN_DECOYS = 3;

/** What the narrator may comment on. */
export const LINE_EVENTS = [
  'lobby', 'waiting', 'timeout', 'vote_unanimous', 'vote_split', 'vote_self', 'hero_all_right', 'hero_none_right',
  'joker_win', 'joker_lost', 'lie_success', 'lie_failed', 'truth_nobody', 'whose_wrong', 'quip_knockout', 'quip_tie',
  'new_leader', 'last_place', 'final_start', 'game_end',
  'sync_match', 'sync_miss', 'sync_end',
] as const;
export type LineEvent = (typeof LINE_EVENTS)[number];

/** One line of text, at most `max` characters. */
const text = (max: number) =>
  z
    .string()
    .max(max, `longer than ${max} characters`)
    .refine((value) => value !== '' && value.trim() === value, 'empty, or has spaces around it')
    .refine((value) => !/[\n\r\t]/.test(value), 'must be one line');

/**
 * A text with {placeholders}: exactly the ones in `names`, each as many times as its [least, most] says.
 * `gap`: has one ___ for the answer.
 */
function template(max: number, names: Record<string, readonly [number, number]>, gap = false) {
  return text(max).superRefine((value, ctx) => {
    const problem = (message: string) => ctx.addIssue({ code: 'custom', message });
    const found = [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]!);
    for (const [name, [least, most]] of Object.entries(names)) {
      const count = found.filter((other) => other === name).length;
      if (count < least || count > most) problem(`{${name}} must be there ${least === most ? least : `${least} to ${most}`} times, not ${count}`);
    }
    for (const name of found) if (!Object.hasOwn(names, name)) problem(`{${name}} doesn't belong here`);
    if (/[{}]/.test(value.replace(/\{\w+\}/g, ''))) problem('a stray { or }');
    const gaps = value.match(/_+/g) ?? [];
    if (gap && (gaps.length !== 1 || gaps[0] !== '___')) problem('must have exactly one gap ___');
    if (!gap && gaps.length > 0) problem('a gap ___ is not for this card');
  });
}

const different = (values: readonly string[]) => new Set(values.map(textKey)).size === values.length;
const answers = z.array(text(MAX_OPTION_LENGTH)).refine(different, 'two of them are the same');
const decoys = answers.refine((list) => list.length >= MIN_DECOYS, `needs at least ${MIN_DECOYS}`);

const level = z.union(WHO_LEVELS.map((value) => z.literal(value)), 'must be 0, 1 or 2');
const ONCE = [1, 1] as const;
const hint = text(MAX_OPTION_LENGTH);
const card = { id: z.string(), level };

const cardSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...card, type: z.literal('vote'), text: template(MAX_QUESTION_LENGTH, {}) }),
  z
    .strictObject({
      ...card,
      type: z.literal('hero'),
      text: template(MAX_QUESTION_LENGTH, { hero: ONCE }),
      options: answers.refine((list) => list.length === HERO_OPTIONS, `must be exactly ${HERO_OPTIONS}`),
      /** The options are pictures. */
      optionsKind: z.literal('emoji').optional(),
    })
    .refine(({ options, optionsKind }) => options.every((option) => /[\p{L}\p{N}]/u.test(option) !== (optionsKind === 'emoji')), {
      path: ['options'],
      message: 'pictures need "optionsKind": "emoji", words must not have it',
    }),
  z.strictObject({ ...card, type: z.literal('quip'), text: template(MAX_QUESTION_LENGTH, { hero: [0, 1] }, true) }),
  z.strictObject({ ...card, type: z.literal('whose'), text: template(MAX_QUESTION_LENGTH, {}) }),
  z.strictObject({ ...card, type: z.literal('truthHero'), text: template(MAX_QUESTION_LENGTH, { hero: ONCE }, true), hint, decoys }),
]);
export type StopCard = z.infer<typeof cardSchema>;

const introSchema = z.union([
  z.strictObject({ text: template(MAX_QUESTION_LENGTH, {}) }),
  /** Only when somebody has won a stop already. */
  z.strictObject({ text: template(MAX_QUESTION_LENGTH, { lastWinner: ONCE }), needs: z.literal('lastWinner') }),
], 'must be a text, or a text with one {lastWinner} and "needs": "lastWinner"');

const stopSchema = z
  .strictObject({
    id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'must be lowercase latin letters, digits and "-"'),
    title: text(MAX_OPTION_LENGTH),
    theme: z.enum(WHO_THEMES),
    level,
    intros: z.array(introSchema).refine((intros) => intros.some((intro) => !('needs' in intro)), 'needs one that always fits'),
    cards: z.array(cardSchema).min(1),
  })
  .superRefine((stop, ctx) => {
    for (const [i, { id, type, level: cardLevel }] of stop.cards.entries()) {
      const problem = (message: string) => ctx.addIssue({ code: 'custom', path: ['cards', i], message });
      if (!isNumbered(id, `${stop.id}.${type}`)) problem(`the id must be ${stop.id}.${type}.<number>`);
      if (cardLevel < stop.level) problem(`level ${cardLevel} is lower than its stop's ${stop.level}`);
    }
  });
export type Stop = z.infer<typeof stopSchema>;

const factSchema = z
  .strictObject({
    ...card,
    type: z.literal('truthWorld'),
    topic: z.string(),
    format: z.literal('gap'),
    text: template(MAX_QUESTION_LENGTH, {}, true),
    hint,
    truth: text(MAX_OPTION_LENGTH),
    /** Other ways to write the truth: a player who does so has not lied. */
    accept: z.array(text(MAX_OPTION_LENGTH)),
    decoys,
    source: z.url({ protocol: /^https$/, message: 'must be an https link' }),
  })
  .superRefine(({ truth, accept, decoys: lies }, ctx) => {
    const right = new Set([truth, ...accept].map(textKey));
    for (const [i, lie] of lies.entries()) {
      if (right.has(textKey(lie))) ctx.addIssue({ code: 'custom', path: ['decoys', i], message: 'is the truth' });
    }
  });
export type WorldFact = z.infer<typeof factSchema>;

const promptSchema = z.strictObject({ ...card, text: template(MAX_QUESTION_LENGTH, {}) });
export type Prompt = z.infer<typeof promptSchema>;

/** A face to make: the emoji shows it, the text says when. */
const situationSchema = promptSchema.extend({ emoji: text(8).refine((value) => !/[\p{L}\p{N}]/u.test(value), 'must be a picture') });

/** What to draw on a friend. */
const doodleSchema = promptSchema.extend({ text: template(MAX_QUESTION_LENGTH, { hero: ONCE }) });

/** Every player is dealt this many words of the others; whoever gets fewer is given spare ones. */
export const DEALT_WORDS = 14;
const words = z.array(text(20)).refine(different, 'two of them are the same');

const contentSchema = z
  .strictObject({
    version: z.literal(1),
    lang: z.enum(WHO_LANGS),
    levels: z.strictObject({ 0: text(MAX_OPTION_LENGTH), 1: text(MAX_OPTION_LENGTH), 2: text(MAX_OPTION_LENGTH) }),
    stops: z.array(stopSchema).min(1),
    /** Three answers at once: the final of the evening of jokes. */
    triples: z.array(promptSchema),
    /** Telepathy, for two. */
    sync: z.array(promptSchema),
    /** "In other people's words". */
    remix: z.strictObject({
      /** Harmless questions: the answers are cut into words. */
      warmups: z.array(promptSchema),
      /** What is answered with them. */
      questions: z.array(promptSchema),
      /** Everybody always has these. */
      common: words,
      /** For whoever is short of words. */
      spare: words.refine((list) => list.length >= 2 * DEALT_WORDS, `needs at least ${2 * DEALT_WORDS}`),
    }),
    /** "Out of context": ordinary questions, whose answers will be made fun of. */
    context: z.array(promptSchema),
    /** "Make this face". */
    mimic: z.array(situationSchema),
    /** "Finish the friend". */
    doodle: z.array(doodleSchema),
    /** "Stretch your face". */
    warp: z.array(promptSchema),
    topics: z.record(z.string(), text(MAX_OPTION_LENGTH)),
    facts: z.array(factSchema),
    /** Lines that would be out of place on an evening: those about the trip, about lies when everybody jokes, about points when there are none; or in the final "pass it on", where nobody lies. */
    silentOn: z.strictObject({ jokes: z.array(z.string()), lies: z.array(z.string()), aboutUs: z.array(z.string()), sync: z.array(z.string()), passItOn: z.array(z.string()) }),
    lines: z.record(z.enum(LINE_EVENTS), z.array(template(MAX_QUESTION_LENGTH, { name: [0, 1] })).min(1)),
  })
  .superRefine(({ stops, triples, sync, remix, context, mimic, doodle, warp, topics, facts, lines, silentOn }, ctx) => {
    const problem = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });
    const lists = { triples: 'triple', sync: 'sync', mimic: 'mimic', doodle: 'doodle', warp: 'warp', facts: 'fact' } as const;
    for (const [list, prefix] of Object.entries(lists)) {
      for (const [i, { id }] of { triples, sync, mimic, doodle, warp, facts }[list as keyof typeof lists].entries()) {
        if (!isNumbered(id, prefix)) problem([list, i], `the id must be ${prefix}.<number>`);
      }
    }
    for (const [list, prefix] of [['warmups', 'warmup'], ['questions', 'remix']] as const) {
      for (const [i, { id }] of remix[list].entries()) {
        if (!isNumbered(id, prefix)) problem(['remix', list, i], `the id must be ${prefix}.<number>`);
      }
    }
    for (const [i, { id, level: promptLevel }] of context.entries()) {
      if (!isNumbered(id, 'context')) problem(['context', i], 'the id must be context.<number>');
      if (promptLevel < MIN_CONTEXT_LEVEL) problem(['context', i], 'this card is not for parents');
    }
    for (const [i, { topic }] of facts.entries()) if (!Object.hasOwn(topics, topic)) problem(['facts', i], `no topic "${topic}"`);

    const said = new Set(Object.values(lines).flat());
    for (const [evening, silent] of Object.entries(silentOn)) {
      for (const [i, line] of silent.entries()) if (!said.has(line)) problem(['silentOn', evening, i], 'no such line');
    }

    // A room remembers by the id what it has played: two cards must never share one.
    const seen = new Set<string>();
    const once = (id: string, path: (string | number)[]) => (seen.has(id) ? problem(path, 'this id is taken') : seen.add(id));
    for (const [s, stop] of stops.entries()) {
      once(stop.id, ['stops', s]);
      for (const [i, { id }] of stop.cards.entries()) once(id, ['stops', s, 'cards', i]);
    }
    for (const [list, items] of Object.entries({ triples, sync, context, mimic, doodle, warp, facts })) {
      for (const [i, { id }] of items.entries()) once(id, [list, i]);
    }
    for (const list of ['warmups', 'questions'] as const) {
      for (const [i, { id }] of remix[list].entries()) once(id, ['remix', list, i]);
    }
  });
export type WhoContent = z.infer<typeof contentSchema>;

function isNumbered(id: string, prefix: string): boolean {
  return id.startsWith(`${prefix}.`) && /^[1-9]\d*$/.test(id.slice(prefix.length + 1));
}

/** "night-train.hero.1 options": the nearest thing that has an id, then the way to the problem in it. */
function placeOf(data: unknown, path: readonly PropertyKey[]): string {
  let here = data;
  let from = '';
  let rest: string[] = [];
  for (const key of path) {
    rest.push(String(key));
    here = typeof here === 'object' && here !== null ? (here as Record<PropertyKey, unknown>)[key] : undefined;
    const id = typeof here === 'object' && here !== null ? (here as { id?: unknown }).id : undefined;
    if (typeof id === 'string') [from, rest] = [id, []];
  }
  return [from, rest.join('.')].filter(Boolean).join(' ') || 'the file';
}

export type ContentCheck = { ok: true; content: WhoContent } | { ok: false; problems: string[] };

/** Every problem of the content, each naming its card. */
export function checkWhoContent(data: unknown): ContentCheck {
  const result = contentSchema.safeParse(data);
  if (result.success) return { ok: true, content: result.data };
  return { ok: false, problems: result.error.issues.map((issue) => `${placeOf(data, issue.path)}: ${issue.message}`) };
}

/** The same cards in every language. */
export type WhoContents = Readonly<Record<WhoLang, WhoContent>>;

/** Letters that a text of this language can't have: it was left untranslated. */
const FOREIGN: Record<WhoLang, RegExp> = { ru: /[іїєґ]/iu, uk: /[ыэъё]/iu, en: /\p{Script=Cyrillic}/u };

/** Everything but the texts, by the id it belongs to: this must be the same in every language. */
function skeletonOf({ levels, stops, triples, sync, remix, context, mimic, doodle, warp, topics, facts, silentOn, lines }: WhoContent): Map<string, string> {
  const bones = new Map<string, unknown>([
    ['levels', Object.keys(levels)],
    ['stops', stops.map(({ id }) => id)],
    ['topics', Object.keys(topics)],
    ['facts', facts.map(({ id }) => id)],
  ]);
  for (const { id, theme, level: stopLevel, intros, cards } of stops) {
    bones.set(id, [theme, stopLevel, intros.map((intro) => 'needs' in intro), cards.map((c) => c.id)]);
    for (const c of cards) {
      const pictures = c.type === 'hero' && c.optionsKind ? c.options : null;
      bones.set(c.id, [c.level, pictures, c.type === 'truthHero' && c.decoys.length, c.text.includes('{hero}')]);
    }
  }
  for (const { id, level: factLevel, topic, source, decoys: lies } of facts) bones.set(id, [factLevel, topic, source, lies.length]);
  for (const [name, prompts] of Object.entries({ triples, sync, context, doodle, warp, warmups: remix.warmups, questions: remix.questions })) {
    bones.set(name, prompts.map((prompt) => [prompt.id, prompt.level]));
  }
  bones.set('mimic', mimic.map(({ id, level: situationLevel, emoji }) => [id, situationLevel, emoji]));
  // By number: `lobby` chooses by it, and a silent line must be the same line.
  for (const event of LINE_EVENTS) bones.set(`lines.${event}`, lines[event].map((line) => line.includes('{name}')));
  const said = LINE_EVENTS.flatMap((event) => lines[event]);
  for (const [evening, silent] of Object.entries(silentOn)) bones.set(`silentOn.${evening}`, silent.map((line) => said.indexOf(line)));
  return new Map([...bones].map(([id, bone]) => [id, JSON.stringify(bone)]));
}

/** What differs from the Russian content, except for the texts. */
export function checkTranslation(original: WhoContent, translated: WhoContent): string[] {
  const [one, other] = [skeletonOf(original), skeletonOf(translated)];
  const ids = new Set([...one.keys(), ...other.keys()]);
  return [...ids].filter((id) => one.get(id) !== other.get(id)).map((id) => `${id}: not as in the Russian file`);
}

/** Texts with letters of another language. */
export function checkLetters(content: WhoContent): string[] {
  const foreign = FOREIGN[content.lang];
  const textsIn = (value: unknown): string[] =>
    typeof value === 'string' ? [value] : typeof value === 'object' && value !== null ? Object.values(value).flatMap(textsIn) : [];
  return textsIn(content).filter((value) => foreign.test(value)).map((value) => `"${value}": letters of another language`);
}

export const whoContentFile = (contentDir: string, lang: WhoLang) => join(contentDir, 'who', `content.${lang}.json`);

function loadFile(contentDir: string, lang: WhoLang, original?: WhoContent): WhoContent {
  const file = whoContentFile(contentDir, lang);
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`${file}: ${(error as Error).message}`);
  }
  const result = checkWhoContent(data);
  const problems = !result.ok
    ? result.problems
    : [
        ...(result.content.lang === lang ? [] : [`lang: must be "${lang}"`]),
        ...checkLetters(result.content),
        ...(original ? checkTranslation(original, result.content) : []),
      ];
  if (!result.ok || problems.length > 0) throw new Error(`${file}:\n${problems.map((problem) => `  ${problem}`).join('\n')}`);
  return result.content;
}

/** Throws with the file name and the problems: a mistake stops the server at startup, not a game later. */
export function loadWhoContents(contentDir: string): WhoContents {
  const ru = loadFile(contentDir, 'ru');
  return { ru, uk: loadFile(contentDir, 'uk', ru), en: loadFile(contentDir, 'en', ru) };
}
