// Server time on the phone. Phone clocks may be seconds or even minutes off,
// so timers are shown in server time: local time + offset.

export interface ClockSample {
  /** Local time when the request was sent. */
  sentAt: number;
  /** Server time in the answer. */
  serverTime: number;
  /** Local time when the answer came back. */
  receivedAt: number;
}

/**
 * Offset to add to Date.now() to get server time. The server read its clock
 * roughly halfway through the round trip; the sample with the shortest round
 * trip has the least guesswork, so it wins.
 */
export function estimateOffset(samples: readonly ClockSample[]): number {
  let best: ClockSample | undefined;
  for (const s of samples) {
    if (!best || s.receivedAt - s.sentAt < best.receivedAt - best.sentAt) best = s;
  }
  if (!best) return 0;
  return best.serverTime - (best.sentAt + best.receivedAt) / 2;
}

/** "7:05" — minutes and seconds left, rounded up so 0:00 means time is really up. */
export function formatRemaining(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

let offset = 0;

export function serverNow(): number {
  return Date.now() + offset;
}

/** Takes a few samples from the server and updates the offset. */
export async function syncClock(ask: () => Promise<number>, count = 3): Promise<void> {
  const samples: ClockSample[] = [];
  for (let i = 0; i < count; i++) {
    try {
      const sentAt = Date.now();
      const serverTime = await ask();
      samples.push({ sentAt, serverTime, receivedAt: Date.now() });
    } catch {
      // A lost sample is fine: the others still count.
    }
  }
  if (samples.length > 0) offset = estimateOffset(samples);
}
