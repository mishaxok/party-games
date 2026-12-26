import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { useT } from '../i18n';

interface Props {
  /** Rendered only while the card is held, so it never sits in the page otherwise. */
  children: ReactNode;
}

/**
 * A face-down card: shows its content only while a finger (or mouse button,
 * or Space/Enter) is held on it. Anything that might leave it open by
 * accident — lifting the finger, sliding off, switching apps — closes it.
 * Content longer than the screen (the spy's list) follows the holding finger.
 */
export function RevealCard({ children }: Props) {
  const t = useT();
  const [revealed, setRevealed] = useState(false);
  /** Where the finger came down. */
  const startY = useRef(0);

  useEffect(() => {
    const hide = () => setRevealed(false);
    window.addEventListener('blur', hide);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('blur', hide);
      document.removeEventListener('visibilitychange', hide);
    };
  }, []);

  const hide = () => setRevealed(false);

  /** Half a screen of sliding goes through the whole content, however long: the finger can't be lifted. */
  function scroll(e: PointerEvent<HTMLDivElement>) {
    if (!revealed) return;
    const card = e.currentTarget;
    const hidden = card.scrollHeight - card.clientHeight;
    const speed = Math.max(1, hidden / (card.clientHeight / 2));
    card.scrollTop = (startY.current - e.clientY) * speed;
  }

  return (
    <div
      className={`reveal-card ${revealed ? 'revealed' : ''}`}
      role="button"
      tabIndex={0}
      aria-pressed={revealed}
      aria-label={t.card.label}
      onPointerDown={(e) => {
        // Keep receiving pointerup even if the finger slides a bit.
        e.currentTarget.setPointerCapture(e.pointerId);
        startY.current = e.clientY;
        setRevealed(true);
      }}
      onPointerMove={scroll}
      onPointerUp={hide}
      onPointerCancel={hide}
      onLostPointerCapture={hide}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          setRevealed(true);
        }
      }}
      onKeyUp={hide}
      onBlur={hide}
      // Long press on phones would open a menu or select text instead.
      onContextMenu={(e) => e.preventDefault()}
    >
      {revealed ? (
        <div className="reveal-content">{children}</div>
      ) : (
        <div className="reveal-cover">
          <span className="reveal-icon">👆</span>
          <span>{t.card.hold}</span>
          <span className="muted">{t.card.release}</span>
        </div>
      )}
    </div>
  );
}
