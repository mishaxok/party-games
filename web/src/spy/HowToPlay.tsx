import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import type { HowToPlayCard } from './rules';

interface Props {
  cards: readonly HowToPlayCard[];
  /** What the room chose (rulesLabel); none outside a room. */
  label?: string;
  onClose: () => void;
}

/** A horizontal swipe longer than this turns the card. */
const SWIPE_PX = 50;

/** Full-screen rules: one short card at a time, turned by buttons, swipes or arrow keys. */
export function HowToPlay({ cards, label, onClose }: Props) {
  const t = useT();
  const [index, setIndex] = useState(0);
  const swipeStart = useRef<number | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const card = cards[index]!;
  const isLast = index === cards.length - 1;

  const go = (next: number) => setIndex(Math.max(0, Math.min(cards.length - 1, next)));

  // Focus the dialog so arrow keys and Esc work right away.
  useEffect(() => dialog.current?.focus(), []);

  return (
    <div
      ref={dialog}
      className="sheet how-to-play"
      role="dialog"
      aria-modal="true"
      aria-labelledby="how-to-play-title"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') go(index + 1);
        else if (e.key === 'ArrowLeft') go(index - 1);
        else if (e.key === 'Escape') onClose();
      }}
      onPointerDown={(e) => {
        swipeStart.current = e.clientX;
      }}
      onPointerUp={(e) => {
        if (swipeStart.current === null) return;
        const dx = e.clientX - swipeStart.current;
        swipeStart.current = null;
        if (dx <= -SWIPE_PX) go(index + 1);
        else if (dx >= SWIPE_PX) go(index - 1);
      }}
    >
      <div className="sheet-body how-to-play-body">
        <div className="how-to-play-top">
          <div>
            <h2 id="how-to-play-title">{t.rules.title}</h2>
            {label && <p className="how-to-play-label muted">{t.rules.inThisRoom}: {label}</p>}
          </div>
          <button type="button" className="icon-btn" aria-label={t.close} onClick={onClose}>
            ✕
          </button>
        </div>

        <section className="card how-to-play-card" aria-live="polite">
          <span className="how-to-play-icon" aria-hidden="true">
            {card.icon}
          </span>
          <h3>{card.title}</h3>
          <p>{card.text}</p>
        </section>

        <div className="dots" aria-label={t.rules.page(index + 1, cards.length)}>
          {cards.map((c, i) => (
            <span key={c.title} className={i === index ? 'dot active' : 'dot'} />
          ))}
        </div>

        <div className="how-to-play-nav">
          <button type="button" disabled={index === 0} onClick={() => go(index - 1)}>
            {t.rules.back}
          </button>
          {isLast ? (
            <button type="button" className="primary" onClick={onClose}>
              {t.rules.done}
            </button>
          ) : (
            <button type="button" className="primary" onClick={() => go(index + 1)}>
              {t.rules.next}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
