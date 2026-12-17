import { pino, type DestinationStream, type Logger } from 'pino';

export type { Logger };

/**
 * What the logs may contain: room codes, counts, reasons, errors.
 * What they must never contain: player names, tokens, anything a player typed.
 * The server code simply doesn't pass those; these keys are hidden anyway as a safety net
 * (at the top level and one level down, e.g. `{ player: { name } }`).
 */
const SECRET_KEYS = [
  'name',
  'playerName',
  'spyName',
  'voterName',
  'suspectName',
  'token',
  'sessionToken',
  'ownerToken',
  'text',
  'question',
  'answer',
];

export interface LoggerOptions {
  /** trace, debug, info (default), warn, error, fatal or silent. */
  level?: string;
  /** Human-readable lines instead of JSON (for `npm run dev`). */
  pretty?: boolean;
  /** Where the lines go (tests); stdout by default. */
  destination?: DestinationStream;
}

/** JSON lines on stdout: `{"level":"info","time":"…","msg":"room created","room":"ABCD"}`. */
export function createLogger(options: LoggerOptions = {}): Logger {
  const destination =
    options.destination ??
    (options.pretty ? { write: (line: string) => void process.stdout.write(formatLine(line)) } : undefined);
  return pino(
    {
      level: options.level ?? 'info',
      base: undefined, // no pid/hostname: one process per container
      timestamp: pino.stdTimeFunctions.isoTime,
      formatters: { level: (label) => ({ level: label }) }, // "info", not 30
      redact: {
        paths: SECRET_KEYS.flatMap((key) => [key, `*.${key}`]),
        censor: '[hidden]',
      },
    },
    destination,
  );
}

/** A logger that writes nothing: the default in tests. */
export const silentLogger: Logger = createLogger({ level: 'silent' });

/** One JSON log line → `12:34:56 INFO  room created  room=ABCD` (plus the stack of an error). */
export function formatLine(line: string): string {
  let entry: Record<string, unknown>;
  try {
    entry = JSON.parse(line) as Record<string, unknown>;
  } catch {
    return line;
  }
  const { time, level, msg, err, ...fields } = entry;
  // Local time for reading; the JSON keeps the exact UTC time.
  const clock = typeof time === 'string' ? new Date(time).toTimeString().slice(0, 8) : '';
  const extra = Object.entries(fields)
    .map(([key, value]) => `${key}=${typeof value === 'string' ? value : JSON.stringify(value)}`)
    .join(' ');
  let out = `${clock} ${String(level).toUpperCase().padEnd(5)} ${String(msg ?? '')}`;
  if (extra) out += `  ${extra}`;
  const stack = (err as { stack?: unknown } | undefined)?.stack;
  if (typeof stack === 'string') out += `\n${stack}`;
  return `${out}\n`;
}
