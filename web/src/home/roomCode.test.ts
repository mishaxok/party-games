import { expect, it } from 'vitest';
import { parseRoomCode } from './roomCode';

it.each(['ABCD', 'abcd', ' abcd ', '\tAbCd\n'])('%j is the room ABCD', (typed) => {
  expect(parseRoomCode(typed)).toBe('ABCD');
});

it.each(['', 'ABC', 'ABCDE', 'AB CD', 'AB1D', 'АВСД', '../x', '<b>x'])('%j is no code', (typed) => {
  expect(parseRoomCode(typed)).toBeNull();
});
