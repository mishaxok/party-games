// Plays the cues (cues.ts). The sounds are made right here from plain tones: no files, no licences.
import { getSettings } from '../settings/settings';
import type { Cue } from './cues';

/** A tone: its pitch in Hz, when it starts and how long it lasts, in seconds. */
type Tone = [pitch: number, start: number, length: number];

const TONES: Record<Cue, Tone[]> = {
  start: [[523, 0, 0.14], [659, 0.12, 0.14], [784, 0.24, 0.3]],
  turn: [[880, 0, 0.12], [1175, 0.13, 0.25]],
  minuteLeft: [[660, 0, 0.12], [660, 0.2, 0.12]],
  timeUp: [[784, 0, 0.2], [587, 0.22, 0.2], [440, 0.44, 0.45]],
  tick: [[988, 0, 0.05]],
  question: [[587, 0, 0.1], [784, 0.1, 0.2]],
  reveal: [[392, 0, 0.1], [523, 0.09, 0.1], [784, 0.18, 0.3]],
  results: [[523, 0, 0.12], [784, 0.12, 0.12], [659, 0.24, 0.12], [1047, 0.36, 0.4]],
};

/** On and off, in ms. */
const BUZZ: Record<Cue, number[]> = {
  start: [60],
  turn: [80, 60, 80],
  minuteLeft: [60],
  timeUp: [200, 100, 200],
  tick: [20],
  question: [40],
  reveal: [80],
  results: [120],
};

const VOLUME = 0.15;

/** iPhones can't: then there is no switch for it either. */
export const canVibrate = () => typeof navigator.vibrate === 'function';

let audio: AudioContext | null = null;

/**
 * Browsers keep a page silent until the player touches it, so this runs on every touch: the first one
 * starts the sound, later ones wake it up after a call or a locked screen.
 */
export async function wakeSound(): Promise<void> {
  if (!getSettings().sound || typeof AudioContext === 'undefined') return;
  try {
    audio ??= new AudioContext();
    if (audio.state !== 'running') await audio.resume();
  } catch {
    // Not allowed or no sound device: the game goes on in silence.
  }
}

/** Once, at the start of the page. */
export function startSound(): void {
  for (const event of ['pointerup', 'click', 'keydown']) {
    document.addEventListener(event, () => void wakeSound(), { capture: true, passive: true });
  }
}

export function playCue(cue: Cue): void {
  const { sound, vibration } = getSettings();
  if (vibration && canVibrate()) navigator.vibrate(BUZZ[cue]);
  // Not touched yet: skip it. Saved for later, it would sound at a wrong moment.
  if (!sound || audio?.state !== 'running') return;
  try {
    for (const tone of TONES[cue]) playTone(audio, tone);
  } catch {
    // A sound is never worth breaking the game.
  }
}

function playTone(context: AudioContext, [pitch, start, length]: Tone): void {
  const from = context.currentTime + start;
  const tone = context.createOscillator();
  const volume = context.createGain();
  tone.type = 'triangle';
  tone.frequency.value = pitch;
  // Up quickly and down smoothly: a sudden start or end clicks.
  volume.gain.setValueAtTime(0, from);
  volume.gain.linearRampToValueAtTime(VOLUME, from + 0.01);
  volume.gain.exponentialRampToValueAtTime(0.001, from + length);
  tone.connect(volume).connect(context.destination);
  tone.start(from);
  tone.stop(from + length);
}
