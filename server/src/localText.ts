// Texts of the content in three languages. The built-in packs are translated; what players write
// (their own packs) is shown as written, whatever the language.
import { PACK_LANGS, type PackLang } from '@party/shared';

export type Translated<T> = Record<PackLang, T>;

/** A plain string is the same in every language. */
export type LocalText = string | Translated<string>;

export function localText(texts: Translated<string>): LocalText {
  return PACK_LANGS.every((lang) => texts[lang] === texts.ru) ? texts.ru : texts;
}

export function textIn(text: LocalText, lang: PackLang): string {
  return typeof text === 'string' ? text : text[lang];
}

/**
 * The one name a text is known by inside the server: for comparing and for the statistics,
 * so that a location stays one location whatever languages the players read.
 */
export function canonical(text: LocalText): string {
  return textIn(text, 'ru');
}

/** The text in every language it has. */
export function allTexts(text: LocalText): string[] {
  return typeof text === 'string' ? [text] : PACK_LANGS.map((lang) => text[lang]);
}

/** Clients are not trusted, and pages opened before an update send no language: then Russian. */
export function parseLang(value: unknown): PackLang {
  return PACK_LANGS.find((lang) => lang === value) ?? 'ru';
}
