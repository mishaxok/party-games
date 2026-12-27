import { describe, expect, it } from 'vitest';
import { estimateOffset, formatRemaining } from './clock';

describe('estimateOffset', () => {
  it('is zero without samples', () => {
    expect(estimateOffset([])).toBe(0);
  });

  it('assumes the server read its clock in the middle of the round trip', () => {
    // Sent at 1000, back at 1100 -> midpoint 1050; server said 6050 -> 5 s ahead.
    expect(estimateOffset([{ sentAt: 1000, serverTime: 6050, receivedAt: 1100 }])).toBe(5000);
  });

  it('trusts the fastest round trip most', () => {
    const offset = estimateOffset([
      { sentAt: 0, serverTime: 900, receivedAt: 1000 }, // slow: 1000 ms trip
      { sentAt: 2000, serverTime: 2010, receivedAt: 2020 }, // fast: 20 ms trip
    ]);
    expect(offset).toBe(0);
  });

  it('handles a phone clock that is behind', () => {
    expect(estimateOffset([{ sentAt: 0, serverTime: -60_000, receivedAt: 0 }])).toBe(-60_000);
  });
});

describe('formatRemaining', () => {
  it.each([
    [8 * 60_000, '8:00'],
    [425_000, '7:05'],
    [59_001, '1:00'],
    [999, '0:01'],
    [0, '0:00'],
    [-5000, '0:00'],
  ])('%i ms -> %s', (ms, text) => {
    expect(formatRemaining(ms)).toBe(text);
  });
});
