import { describe, expect, it } from 'vitest';
import { spyRoomPath } from './spy.js';

describe('spyRoomPath', () => {
  it('builds the invite path of a room', () => {
    expect(spyRoomPath('ABCD')).toBe('/spy/ABCD');
  });
});
