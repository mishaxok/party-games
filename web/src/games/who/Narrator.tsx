/** What the narrator says: one line, in the way of nobody. `after`, in seconds: not before the answer above it is shown. */
export function Narrator({ line, after = 0 }: { line: string | null; after?: number }) {
  if (!line) return null;
  return (
    <p className={after > 0 ? 'narrator later' : 'narrator'} style={after > 0 ? { animationDelay: `${after}s` } : undefined}>
      {line}
    </p>
  );
}
