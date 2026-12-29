import { maxPlayersOf, stopsNeeded, type WhoProgram, type WhoRoomView } from '@party/shared';
import type { WhoTexts } from './texts';

/** It goes from stop to stop, so the words of the trip fit it. */
export const isTripLike = (program: WhoProgram): program is 'trip' | 'sync' => program === 'trip' || program === 'sync';

/** Under the button that starts a trip: what it still waits for. */
export function startHint(texts: WhoTexts, { game, players }: WhoRoomView, isHost: boolean): { text: string; blocked?: boolean } {
  const { program } = game.settings;
  const most = maxPlayersOf(program);
  if (most !== null && players.length > most) return { text: texts.errors.TOO_MANY_PLAYERS, blocked: true };
  const need = stopsNeeded(game.settings);
  if (game.stopsAvailable < need) return { text: texts.settings.fewStops(game.stopsAvailable, need), blocked: true };
  const { adults } = game;
  if (adults && adults.confirmed < adults.total) {
    return { text: `18+ · ${texts.adults.count(adults.confirmed, adults.total)}`, blocked: true };
  }
  const { ready, waitHost } = isTripLike(program) ? texts : texts.evening;
  return { text: isHost ? ready : waitHost };
}
