import { useState } from 'react';
import { WHO, type Drawing, type Warp, type WhoAction, type WhoErrorCode } from '@party/shared';
import { useT, type Texts } from '../../i18n';
import { withNumber } from '../../i18n/plural';
import type { MoveOutcome } from '../../room/outcomes';
import { sendMove, startGame } from '../../room/socket';
import { useWhoTexts, type WhoTexts } from './texts';

type Outcome = MoveOutcome<WhoErrorCode>;

/** A move; what comes of it arrives via 'room:state'. */
export const act = (action: WhoAction): Promise<Outcome> => sendMove<WhoErrorCode>(action);
export const startTrip = (): Promise<Outcome> => startGame();

/** What is typed or drawn so far. false: it never got there (no connection, or the phone isn't back in the room yet). */
export async function sendDraft(step: string, texts: string[] | number[] | Drawing | Warp): Promise<boolean> {
  const outcome = await act({ type: 'draft', step, texts });
  return outcome.ok || (outcome.error !== 'NO_RESPONSE' && outcome.error !== 'NOT_IN_ROOM');
}

/** Why the server refused: the game's own words, or the ones every game has. */
export function whoError(t: Texts, texts: WhoTexts, code: string): string {
  const own: Partial<Record<string, string>> = texts.errors;
  const common: Partial<Record<string, Texts['errors']['game'][keyof Texts['errors']['game']]>> = t.errors.game;
  return own[code] ?? withNumber(common[code] ?? t.errors.game.INVALID_ACTION, WHO.minPlayers);
}

/** Runs moves one at a time and keeps what the last one was refused for. */
export function useMoves() {
  const t = useT();
  const texts = useWhoTexts();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(move: () => Promise<Outcome>) {
    setBusy(true);
    setError('');
    const outcome = await move();
    // Too late by a moment: the phone has the next screen already, there is nothing to explain.
    if (!outcome.ok && outcome.error !== 'STEP_OVER') setError(whoError(t, texts, outcome.error));
    setBusy(false);
  }
  return { busy, error, run };
}
