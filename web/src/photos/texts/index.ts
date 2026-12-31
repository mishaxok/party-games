// The texts about photos, loaded with the screens that take them.
import { useLang } from '../../i18n';
import type { Lang } from '../../i18n/languages';
import type { PhotoProblem } from '../api';
import { en } from './en';
import { ru, type PhotoTexts } from './ru';
import { uk } from './uk';

const TEXTS: Record<Lang, PhotoTexts> = { ru, uk, en };

export const usePhotoTexts = (): PhotoTexts => TEXTS[useLang()];

const KINDS: Record<PhotoProblem, keyof PhotoTexts['problems']> = {
  NETWORK: 'network',
  NOT_A_PHOTO: 'notAPhoto',
  TOO_LARGE: 'notAPhoto',
  BAD_REQUEST: 'notAPhoto',
  NO_ROOM_LEFT: 'full',
  RATE_LIMITED: 'tooMany',
  NOT_NOW: 'late',
  UNAUTHORIZED: 'late',
  NOT_FOUND: 'late',
};

/** An answer this page doesn't know yet (the server is newer): as if there were none. */
export const problemText = (texts: PhotoTexts, problem: PhotoProblem): string => texts.problems[KINDS[problem] ?? 'network'];
