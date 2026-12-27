import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Card, RoomView } from '@party/shared';
import { roomCue, timerCue, type PublicRoom } from './cues';

const lobby: PublicRoom = { code: 'ABCD', phase: 'lobby', roundNumber: 0, round: null };
const playing = (askerId: string, waitingForId: string | null = null, roundNumber = 1): PublicRoom => ({
  code: 'ABCD',
  phase: 'playing',
  roundNumber,
  round: { askerId, waitingForId },
});
const results: PublicRoom = { ...lobby, phase: 'results', roundNumber: 1 };

describe('roomCue', () => {
  it('a round starts, for the first asker too; the results come', () => {
    expect(roomCue(lobby, playing('a'), 'a')).toBe('start');
    expect(roomCue(lobby, playing('a'), 'b')).toBe('start');
    expect(roomCue(results, playing('a', null, 2), 'b')).toBe('start');
    expect(roomCue(playing('a'), results, 'b')).toBe('results');
  });

  it('your turn: only on your phone, once', () => {
    expect(roomCue(playing('a'), playing('b'), 'b')).toBe('turn');
    expect(roomCue(playing('a'), playing('b'), 'c')).toBeNull();
    expect(roomCue(playing('b'), playing('b'), 'b')).toBeNull(); // somebody voted
  });

  it('online, being asked is your turn, and it goes on after the answer', () => {
    expect(roomCue(playing('a'), playing('a', 'b'), 'b')).toBe('turn');
    expect(roomCue(playing('a', 'b'), playing('b'), 'b')).toBeNull();
    // The player asked has left: the asker's move again.
    expect(roomCue(playing('a', 'b'), playing('a'), 'a')).toBe('turn');
  });

  it('silence on coming in, in another room, and when a round is called off', () => {
    expect(roomCue(null, playing('a'), 'a')).toBeNull();
    expect(roomCue({ ...lobby, code: 'WXYZ' }, playing('a'), 'a')).toBeNull();
    expect(roomCue(playing('a'), lobby, 'a')).toBeNull();
    expect(roomCue(results, lobby, 'a')).toBeNull();
    expect(roomCue(playing('a'), null, 'a')).toBeNull();
  });
});

it('timerCue: a minute left and the time up, each once and only on time', () => {
  expect(timerCue(60_200, 59_950)).toBe('minuteLeft');
  expect(timerCue(59_950, 59_700)).toBeNull();
  expect(timerCue(200, -50)).toBe('timeUp');
  expect(timerCue(-50, -300)).toBeNull();
  expect(timerCue(90_000, 30_000)).toBeNull(); // the phone slept through it
  expect(timerCue(90_000, -10)).toBe('timeUp');
});

describe('a sound never gives the spy away', () => {
  const cards: Card[] = [
    { isSpy: true, mode: 'locations', category: null, choices: ['Маяк'] },
    { isSpy: false, mode: 'locations', location: 'Маяк', role: 'Турист' },
  ];

  it('the spy and a civilian hear the same in the same place', () => {
    const steps = [lobby, playing('a'), playing('b'), playing('b', 'c'), playing('c'), results];
    const heard = cards.map((card) =>
      steps.slice(1).map((now, i) => {
        // Real rooms carry the card; the cue must not change with it.
        const withCard = (room: PublicRoom) => ({ ...room, card }) as unknown as RoomView;
        return roomCue(withCard(steps[i]!), withCard(now), 'b');
      }),
    );
    expect(heard[0]).toEqual(heard[1]);
    expect(heard[0]).toEqual(['start', 'turn', null, null, 'results']);
  });

  // A sound for opening the card or naming the location would be heard by the whole table.
  it('only these files make sounds', () => {
    const src = fileURLToPath(new URL('..', import.meta.url));
    const noisy = readdirSync(src, { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.tsx?$/.test(file) && !file.includes('.test.'))
      .filter((file) => /playCue\(|\.vibrate\b|AudioContext|new Audio\b|<audio/.test(readFileSync(`${src}/${file}`, 'utf8')));
    expect(noisy.sort()).toEqual(['games/spy/RoundTimer.tsx', 'games/who/StepTimer.tsx', 'room/RoomApp.tsx', 'settings/SettingsButton.tsx', 'sound/play.ts']);
  });
});
