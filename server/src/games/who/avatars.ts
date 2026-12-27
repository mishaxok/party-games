// The animals of the players: given on coming in, kept for as long as they are in the room.
import { WHO_AVATARS } from '@party/shared';
import type { GameContext } from '../../core/game.js';
import type { WhoSlot } from './state.js';

type Avatars = Readonly<Record<string, number>>;

/** One that nobody has; those who have left hold theirs too, while it may be on the screens (a trip, the results). */
export function giveAvatar(slot: WhoSlot, playerId: string, ctx: GameContext): WhoSlot {
  const free = (avatars: Avatars) => WHO_AVATARS.map((_, i) => i).filter((i) => !Object.values(avatars).includes(i));
  const { avatars } = slot.memory;
  const any = free(avatars);
  const from = any.length > 0 ? any : free(onlyHere(avatars, ctx));
  const avatar = from[Math.floor(ctx.random() * from.length)]!;
  return { ...slot, memory: { ...slot.memory, avatars: { ...avatars, [playerId]: avatar } } };
}

/** Without those who are not in the room any more. */
export function onlyHere(avatars: Avatars, ctx: GameContext): Avatars {
  return Object.fromEntries(Object.entries(avatars).filter(([id]) => ctx.players.some((p) => p.id === id)));
}
