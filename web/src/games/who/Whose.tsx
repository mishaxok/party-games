import type { WhoStep, WhoWhoseCard } from '@party/shared';
import { CardStep } from './CardStep';
import { NameList } from './Choice';
import { TextAnswer } from './TextAnswer';
import { useWhoTexts } from './texts';

interface Props {
  card: WhoWhoseCard;
  names: Record<string, string>;
  step: WhoStep;
  now: number;
  playerId: string;
  connected: boolean;
  line: string | null;
}

/**
 * Everybody writes a fact about themselves, then names the author of each. The author's screen is
 * like the others': whoever looks over their shoulder sees only one more line.
 */
export function WhoseStep({ card, names, step, now, playerId, connected, line }: Props) {
  const { whose: text, truth, game } = useWhoTexts();
  const { entry, turn, mine } = card;
  const canSwap = card.swapUntil !== null && now < card.swapUntil;
  return (
    <CardStep card={card} step={step} hint={line ?? (canSwap ? game.swapOnce : mine !== null ? truth.chosen : '')} canSwap={canSwap}>
      {(send, busy) => (
        <>
          {entry && (
            <>
              {card.swapped && <p className="muted hint">{game.swapped}</p>}
              <p className="muted hint">{text.write}</p>
              <TextAnswer entry={entry} labels={[text.label]} step={step} busy={busy} connected={connected} onSend={send} />
            </>
          )}
          {turn && (
            <>
              <p className="fact">{turn.fact}</p>
              <p className="muted hint">{turn.isMine ? text.isYours : text.choose}</p>
              <NameList card={card} names={names} playerId={playerId} busy={busy} onAnswer={(id) => void send(id)} />
            </>
          )}
        </>
      )}
    </CardStep>
  );
}
