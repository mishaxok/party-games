import type { PhotoTexts } from './ru';

export const en: PhotoTexts = {
  take: 'Take a photo',
  retake: 'Take another',
  send: 'Send',
  sent: 'Your photo is sent, waiting for the others.',
  yours: 'Your photo',
  privacy: 'Only the players in this room will see the photos. They are deleted after the game.',
  loading: 'Loading the photo…',
  notLoaded: 'The photo did not load',
  again: 'Try again',
  drawing: { loading: 'Loading the drawing…', notLoaded: 'The drawing did not load' },
  problems: {
    network: 'No connection. Your photo is still here, try sending it again.',
    notAPhoto: 'This photo could not be opened. Take another one.',
    full: 'There are too many photos right now, no space is left. Try a bit later.',
    tooMany: 'Too many photos in a row. Wait a few minutes.',
    late: 'The game is no longer waiting for this photo.',
  },
};
