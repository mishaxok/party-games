// docs/QUESTIONS.md and QUESTIONS.<lang>.md: the same content for people to read. Made from the files, never
// edited by hand. The headings are always in Russian: whoever checks a translation knows them from the original.
import type { WhoLang, WhoLevel, WhoTheme } from '@party/shared';
import type { LineEvent, StopCard, WhoContent } from './content.js';

const MARKS: Record<WhoLevel, string> = { 0: '🟢', 1: '🟡', 2: '🔴' };

const THEME_NAMES: Record<WhoTheme, string> = {
  travel: 'путешествия',
  love: 'любовь',
  internet: 'интернет',
  home: 'быт',
  work: 'работа и учёба',
  family: 'семья',
  money: 'деньги',
  nostalgia: 'ностальгия',
  tech: 'технологии',
  health: 'спорт',
  party: 'вечеринка',
};

const CARD_NAMES: Record<StopCard['type'], string> = {
  vote: 'Кто из нас?',
  hero: 'Что выберет герой?',
  quip: 'Смешнее всех',
  whose: 'Чей факт?',
  truthHero: 'Правда о герое',
};

const EVENT_NAMES: Record<LineEvent, string> = {
  lobby: 'Лобби',
  waiting: 'Ждём последнего',
  timeout: 'Время вышло',
  vote_unanimous: 'Все проголосовали одинаково',
  vote_split: 'Все проголосовали по-разному',
  vote_self: 'Голос за себя',
  hero_all_right: 'Героя угадали все',
  hero_none_right: 'Героя не угадал никто',
  joker_win: 'Джокер сработал',
  joker_lost: 'Джокер сгорел',
  lie_success: 'На ложь купились почти все',
  lie_failed: 'На ложь не купился никто',
  truth_nobody: 'Правду никто не нашёл',
  whose_wrong: 'Автора факта не угадали',
  quip_knockout: 'Все голоса одной шутке',
  quip_tie: 'Ничья в битве',
  new_leader: 'Сменился лидер',
  last_place: 'Последнее место',
  final_start: 'Начало финала',
  game_end: 'Конец игры',
  sync_match: '«Синхрон»: ответы совпали',
  sync_miss: '«Синхрон»: ответы не совпали',
  sync_end: 'Конец «Синхрона»',
};

const TITLES: Record<WhoLang, string> = { ru: '', uk: ': українською', en: ': in English' };

export const questionsFile = (lang: WhoLang) => (lang === 'ru' ? 'docs/QUESTIONS.md' : `docs/QUESTIONS.${lang}.md`);

const row = ({ level, text, id }: { level: WhoLevel; text: string; id: string }, hint?: string) =>
  `- ${MARKS[level]} ${text}${hint ? ` *(${hint})*` : ''} \`${id}\``;

function cardRows(card: StopCard): string[] {
  if (card.type === 'hero') return [row(card), `  - ${card.options.join(' · ')}`];
  if (card.type === 'truthHero') return [row(card, card.hint), `  - Обманки: ${card.decoys.join(' · ')}`];
  return [row(card)];
}

/** The whole file. Every block is followed by an empty line. */
export function questionsText({ lang, stops, facts, topics, triples, sync, remix, context, mimic, doodle, warp, lines }: WhoContent): string {
  const cardCount = stops.reduce((sum, stop) => sum + stop.cards.length, 0);
  const file = `content/who/content.${lang}.json`;
  const blocks: string[] = [
    `# Вопросы для «Кто из нас?»${TITLES[lang]}`,
    `Карточек: ${cardCount}, остановок: ${stops.length}, фактов о мире: ${facts.length}. ` +
      `Этот файл — для чтения, его собирает скрипт из \`${file}\`.`,
    '**Кому показываем:** 🟢 можно с родителями · 🟡 для друзей · 🔴 только 18+',
    `**Как править:** у каждой карточки есть код, например \`gym.vote.3\`: по нему её легко найти в \`${file}\`. ` +
      'Поправил там — запусти `npm run content:questions`. `{hero}` — имя героя, `___` — место, куда игроки вписывают ответ.',
    '---',
  ];

  for (const stop of stops) {
    blocks.push(`## ${stop.title}${stop.level > 0 ? ` ${MARKS[stop.level]}` : ''}`);
    blocks.push(`Тема: ${THEME_NAMES[stop.theme]}.`);
    blocks.push(stop.intros.map((intro) => `> ${intro.text}`).join('\n>\n'));
    for (const [type, name] of Object.entries(CARD_NAMES)) {
      const rows = stop.cards.filter((card) => card.type === type).flatMap(cardRows);
      if (rows.length > 0) blocks.push(`### ${name}`, rows.join('\n'));
    }
    blocks.push('---');
  }

  blocks.push('## Правда или бред: факты о мире', 'Все факты настоящие, у каждого есть источник.');
  for (const [topic, name] of Object.entries(topics)) {
    const rows = facts
      .filter((fact) => fact.topic === topic)
      .flatMap((fact) => [
        row(fact, fact.hint),
        `  - Правда: **${fact.truth}**. Обманки: ${fact.decoys.join(' · ')}. [Источник](${fact.source})`,
      ]);
    if (rows.length > 0) blocks.push(`### ${name}`, rows.join('\n'));
  }
  blocks.push('---');

  blocks.push('## Три слова: финал «Вечера шуток»', triples.map((triple) => row(triple)).join('\n'));
  blocks.push(
    '## Телепатия: темы для двоих',
    sync.map(({ level, text }) => (level > 0 ? `${MARKS[level]} ${text}` : text)).join(' · '),
  );
  blocks.push('## Чужими словами', '**Разминка:** ответы режутся на слова и достаются другим.', remix.warmups.map((prompt) => row(prompt)).join('\n'));
  blocks.push('**Вопросы для битв:** отвечают только чужими словами.', remix.questions.map((prompt) => row(prompt)).join('\n'));
  blocks.push(`**Есть у всех:** ${remix.common.join(' · ')}`, `**Запасные слова:** ${remix.spare.join(' · ')}`);
  blocks.push('## Вырвано из контекста', 'К ответам на эти вопросы другие придумывают нелепые заголовки.', context.map((prompt) => row(prompt)).join('\n'));
  blocks.push('## Повтори лицо', 'Все делают селфи с таким лицом, потом выбирают лучшее.', mimic.map((prompt) => row({ ...prompt, text: `${prompt.emoji} ${prompt.text}` })).join('\n'));
  blocks.push('## Дорисуй друга', 'Все рисуют на эту тему поверх фото героя, потом выбирают лучший рисунок.', doodle.map((prompt) => row(prompt)).join('\n'));
  blocks.push('## Растяни лицо', 'Все растягивают и сжимают своё селфи под это задание, потом выбирают лучшее лицо.', warp.map((prompt) => row(prompt)).join('\n'));
  blocks.push('## Реплики рассказчика', '`{name}` — имя игрока.');
  for (const [event, name] of Object.entries(EVENT_NAMES)) {
    blocks.push(`**${name}** \`${event}\``, lines[event as LineEvent].map((line) => `- ${line}`).join('\n'));
  }
  return `${blocks.join('\n\n')}\n`;
}
