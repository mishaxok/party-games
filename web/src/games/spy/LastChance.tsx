import { LAST_CHANCE_MS, type Card, type RoundInfo, type SpyMode } from '@party/shared';
import { useT } from '../../i18n';
import { GuessForm } from './GuessForm';
import { RoundTimer } from './RoundTimer';

interface Props {
  lastChance: NonNullable<RoundInfo['lastChance']>;
  mode: SpyMode;
  /** The viewer's own card: the spy's opens the answer. */
  card: Card | null;
  busy: boolean;
  onGuess: (answer: string) => void;
}

/** The spy is voted out and has one try left; everyone sees who it is and how much time there is. */
export function LastChance({ lastChance, mode, card, busy, onGuess }: Props) {
  const t = useT();
  return (
    <section className="last-chance" aria-label={t.lastChance.label}>
      <p className="result-title">{t.lastChance.caught(lastChance.spyName)}</p>
      <div className="last-chance-timer">
        <RoundTimer endsAt={lastChance.endsAt} durationMs={LAST_CHANCE_MS} />
        <p>{t.lastChance.toName[mode]}</p>
      </div>
      {card?.isSpy ? (
        <>
          <p className="turn-title">{t.lastChance.you}</p>
          <GuessForm card={card} busy={busy} onGuess={onGuess} />
        </>
      ) : (
        <p>{t.lastChance.wait(lastChance.spyName)}</p>
      )}
    </section>
  );
}
