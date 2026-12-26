// Short codes people read out loud and type on phones: rooms ("KLRS") and shared packs.

/** Latin letters without I and O, which are easy to mix up with 1 and 0. */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

/** A random free code. `random` is like Math.random: from 0 up to, not including, 1. */
export function generateCode(length: number, isTaken: (code: string) => boolean, random: () => number): string {
  for (;;) {
    let code = '';
    for (let i = 0; i < length; i++) code += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)];
    if (!isTaken(code)) return code;
  }
}

/** Players type codes on phones, so be forgiving: "  abcd " -> "ABCD". */
export function normalizeCode(input: string): string {
  return input.trim().toUpperCase();
}
