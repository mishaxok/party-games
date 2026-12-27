/** What the narrator says: one line, in the way of nobody. `later`: not before the answer above it is shown. */
export function Narrator({ line, later = false }: { line: string | null; later?: boolean }) {
  return line && <p className={later ? 'narrator later' : 'narrator'}>{line}</p>;
}
