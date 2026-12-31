import { useEffect, useRef, type RefObject } from 'react';
import type { WhoStep } from '@party/shared';
import { serverNow } from '../../room/clock';
import { createDrafts, type Drafts } from './drafts';

/** The drafts of one step (drafts.ts). `send` gets the step they belong to, whatever the screen shows by then; it answers false if the draft never got there. */
export function useDrafts<Typed>({ id, endsAt }: Pick<WhoStep, 'id' | 'endsAt'>, send: (step: string, typed: Typed) => Promise<boolean>): RefObject<Drafts<Typed> | null> {
  const drafts = useRef<Drafts<Typed>>(null);
  const latest = useRef(send);
  latest.current = send;

  useEffect(() => {
    const current = createDrafts<Typed>({
      send: (typed) => latest.current(id, typed),
      timeLeft: () => (endsAt === null ? null : endsAt - serverNow()),
    });
    drafts.current = current;
    // A locked phone or another app: the page may never come back. (On a reload nothing gets out any more.)
    const onHide = () => document.hidden && current.flush();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      current.stop();
    };
  }, [id, endsAt]);
  return drafts;
}
