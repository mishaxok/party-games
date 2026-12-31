// What players write: cleaning, one look for the truth and the lies, equal answers. The rules are
// in docs/SPEC-who.md, section 9. Pure functions; the texts themselves are kept by writing.ts.

/** Much longer than any answer: not worth looking into. */
const MAX_RAW_LENGTH = 1000;
/** Marks that can't be seen but would make equal texts different, or turn the line around. */
const INVISIBLE = /[\u00ad\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
const VISIBLE = /[\p{L}\p{N}\p{P}\p{S}]/u;

/** One line without spare spaces; '' if nothing can be seen in it. null: not a text, or longer than `maxLength`. */
export function cleanText(text: unknown, maxLength: number): string | null {
  if (typeof text !== 'string' || text.length > MAX_RAW_LENGTH) return null;
  const clean = text.normalize('NFC').replace(INVISIBLE, '').replace(/[\p{Cc}\s]+/gu, ' ').trim();
  if (clean.length > maxLength) return null;
  return VISIBLE.test(clean) ? clean : '';
}

const QUOTES: Readonly<Record<string, string>> = { '«': '»', '„': '“', '“': '”', '"': '"', "'": "'", '‘': '’' };

/** Takes the quotes off if they are around the whole text: not off «да» или «нет». */
function unquoted(text: string): string {
  const [open, close] = [text[0]!, QUOTES[text[0]!]];
  if (close === undefined || text.length < 2 || !text.endsWith(close)) return text;
  const inside = text.slice(1, -1);
  let depth = 0;
  for (const char of inside) {
    if (char === close) depth--;
    else if (char === open) depth++;
    if (depth < 0) return text;
  }
  return inside.trim();
}

/** The truth, the lies and the decoys look alike: nothing in the writing tells which is which. */
export function normalizeForDisplay(text: string): string {
  let bare = text.replace(/\s+/g, ' ').trim();
  for (let before = ''; before !== bare; ) {
    before = bare;
    // An ellipsis stays: it is meant.
    bare = unquoted(bare.replace(/(?<!\.)\.$/, '').trim());
    if (bare === '') return text.trim(); // it was nothing but dots and quotes
  }
  const shouts = !/\p{Ll}/u.test(bare);
  // Phones write п'ять and п’ять, don't and don’t.
  const even = bare.replace(/(?<=\p{L})['`´ʼ‘](?=\p{L})/gu, '’');
  return even.replace(/\p{L}+/gu, (word) => (!shouts && /^\p{Lu}{2,}$/u.test(word) ? word : word.toLowerCase()));
}

/** Only for comparing: nobody sees it. */
export function normalizeForCompare(text: string): string {
  const lower = text.normalize('NFC').toLowerCase().replace(/[`´ʼ]/g, '’').replaceAll('ё', 'е');
  const words = lower.replace(/[\p{P}\s]+/gu, ' ').trim();
  return words || lower.trim(); // "!!!" is not the same as "???"
}

/** The same words. For jokes: in a pun one letter may be all there is. */
export function isSameText(a: string, b: string): boolean {
  return normalizeForCompare(a) === normalizeForCompare(b);
}

/** From this length on one letter is a typo, not another word. */
const MIN_TYPO_LENGTH = 5;
const digitsOf = (text: string) => text.replace(/\P{N}+/gu, '');

/** The same words, or a typo away. For the truth and the lies. Another number is another answer. */
export function isSameAnswer(a: string, b: string): boolean {
  const [one, two] = [normalizeForCompare(a), normalizeForCompare(b)];
  if (one === two) return true;
  if (Math.min(one.length, two.length) < MIN_TYPO_LENGTH || digitsOf(one) !== digitsOf(two)) return false;
  return isOneLetterAway(one, two);
}

/** One letter is another, extra or missing. */
function isOneLetterAway(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (long.length - short.length > 1) return false;
  let same = 0;
  while (same < short.length && short[same] === long[same]) same++;
  return short.slice(same + (short.length === long.length ? 1 : 0)) === long.slice(same + 1);
}
