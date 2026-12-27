import { createContext, useContext } from 'react';
import { WHO_AVATARS } from '@party/shared';

/** Player id -> an index in WHO_AVATARS: the same for every screen of the room. */
export const Avatars = createContext<Record<string, number>>({});

/** The player's animal on a circle of its own colour. The name is always beside it, so screen readers skip it. */
export function Avatar({ id, big = false }: { id: string; big?: boolean }) {
  const avatar = useContext(Avatars)[id];
  if (avatar === undefined) return null;
  return (
    <span
      className={big ? 'avatar big' : 'avatar'}
      style={{ backgroundColor: `hsl(${(avatar * 360) / WHO_AVATARS.length} 65% 72%)` }}
      aria-hidden="true"
    >
      {WHO_AVATARS[avatar]}
    </span>
  );
}
