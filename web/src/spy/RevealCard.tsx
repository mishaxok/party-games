import { useEffect, useState, type ReactNode } from 'react';

interface Props {
  /** Rendered only while the card is held, so it never sits in the page otherwise. */
  children: ReactNode;
}

/**
 * A face-down card: shows its content only while a finger (or mouse button,
 * or Space/Enter) is held on it. Anything that might leave it open by
 * accident — lifting the finger, sliding off, switching apps — closes it.
 */
export function RevealCard({ children }: Props) {
  const [revealed, setRevealed] = useState(false);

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

  return (
    <div
      className={`reveal-card ${revealed ? 'revealed' : ''}`}
      role="button"
      tabIndex={0}
      aria-pressed={revealed}
      aria-label="Твоя карточка: держи, чтобы посмотреть"
      onPointerDown={(e) => {
        // Keep receiving pointerup even if the finger slides a bit.
        e.currentTarget.setPointerCapture(e.pointerId);
        setRevealed(true);
      }}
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
          <span>Держи палец, чтобы посмотреть</span>
          <span className="muted">Отпусти — и карточка закроется</span>
        </div>
      )}
    </div>
  );
}
