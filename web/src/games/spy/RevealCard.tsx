import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { useT } from '../../i18n';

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
  const card = useRef<HTMLDivElement>(null);
  /** The content is longer than the screen: say how to scroll it. */
  const [tooLong, setTooLong] = useState(false);

  useEffect(() => {
    const hide = () => setRevealed(false);
    window.addEventListener('blur', hide);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('blur', hide);
      document.removeEventListener('visibilitychange', hide);
    };
  }, []);

  // Depends on the list, the font and the text size, so measure (before the card is painted).
  useLayoutEffect(() => {
    setTooLong(revealed && card.current!.scrollHeight > card.current!.clientHeight);
  }, [revealed]);

  const hide = () => setRevealed(false);

  /** Half a screen of sliding goes through the whole content, however long: the finger can't be lifted. */
  function scroll(e: PointerEvent<HTMLDivElement>) {
    if (!revealed) return;
    const { scrollHeight, clientHeight } = e.currentTarget;
    const speed = Math.max(1, (scrollHeight - clientHeight) / (clientHeight / 2));
    e.currentTarget.scrollTop = (startY.current - e.clientY) * speed;
  }

  return (
    <div
      ref={card}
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
        <div className="reveal-content">
          {tooLong && <p className="muted">{t.card.scroll} 👆</p>}
          {children}
        </div>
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
