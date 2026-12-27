/** The form after a number, for Russian and Ukrainian: plural(2, ['голос', 'голоса', 'голосов']) → 'голоса'. */
export function plural(n: number, [one, few, many]: readonly [string, string, string]): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

/** The number with its word: "2 голоса". */
export const count = (n: number, forms: readonly [string, string, string]): string => `${n} ${plural(n, forms)}`;

/** English: "1 vote", "2 votes". */
export const countEn = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** A text of a list where some name a number that is known only on the screen (the players a game needs). */
export type NumberText = string | ((n: number) => string);
export const withNumber = (text: NumberText, n: number): string => (typeof text === 'string' ? text : text(n));
