import { WHO_STOPS, type WhoRoomView } from '@party/shared';
import type { WhoTexts } from './texts';

/** Under the button that starts a trip: what it still waits for. */
export function startHint(texts: WhoTexts, { game }: WhoRoomView, isHost: boolean): { text: string; blocked?: boolean } {
  const need = WHO_STOPS[game.settings.length];
  if (game.stopsAvailable < need) return { text: texts.settings.fewStops(game.stopsAvailable, need), blocked: true };
  const { adults } = game;
  if (adults && adults.confirmed < adults.total) {
    return { text: `18+ · ${texts.adults.count(adults.confirmed, adults.total)}`, blocked: true };
  }
  return { text: isHost ? texts.ready : texts.waitHost };
}
