import { PackRequestError } from '../api';
import type { PackTexts } from './ru';

/** What to show for a failed request; anything unexpected as it is. */
export function packErrorText(t: PackTexts, failure: unknown): string {
  if (!(failure instanceof PackRequestError)) return String(failure);
  if (failure.code === 'RATE_LIMITED' && failure.retryAfter) {
    return t.waitMinutes(Math.max(1, Math.ceil(failure.retryAfter / 60)));
  }
  return t.errors[failure.code];
}
