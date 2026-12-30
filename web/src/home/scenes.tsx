// The small live scene on each game's card. For the eye only: the card's texts say the same,
// so screen readers and the keyboard skip the scenes.
import { useEffect, useRef, useState, type ComponentType, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { WHO_AVATARS, type GameId } from '@party/shared';
import { useT } from '../i18n';
import { useHomeTexts } from './texts';
import './scenes.css';

/** Shorter is a tap, and a tap opens the game. */
const HOLD_MS = 180;

/** Three covered cards. The middle one opens while it is held, like the card in the game. */
function SpyScene() {
  const t = useHomeTexts();
  const { card } = useT();
  const [open, setOpen] = useState(false);
  const timer = useRef<number>(undefined);
  /** The press now ending was a hold: its click must not follow the link around the scene. */
  const held = useRef(false);

  function close() {
    window.clearTimeout(timer.current);
    setOpen(false);
  }

  useEffect(() => {
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('blur', close);
      window.clearTimeout(timer.current);
    };
  }, []);

  function press(event: PointerEvent<HTMLDivElement>) {
    held.current = false;
    if (event.button !== 0) return;
    // The release, and so the click, comes here even if the pointer slides off.
    event.currentTarget.setPointerCapture(event.pointerId);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      held.current = true;
      setOpen(true);
    }, HOLD_MS);
  }

  function stopIfHeld(event: MouseEvent) {
    if (held.current) event.preventDefault();
  }

  return (
    <div
      className={open ? 'scene scene-spy open' : 'scene scene-spy'}
      aria-hidden="true"
      onPointerDown={press}
      onPointerUp={close}
      onPointerCancel={close}
      onClick={stopIfHeld}
      // A long press on a link opens the phone's own menu.
      onContextMenu={stopIfHeld}
    >
      <div className="spy-card left">
        <div className="spy-face covered" />
      </div>
      <div className="spy-card right">
        <div className="spy-face covered" />
      </div>
      <div className="spy-card yours">
        <div className="spy-turn">
          <div className="spy-face covered">
            <span className="spy-icon">👆</span>
            <b className="spy-hold">{t.spy.hold}</b>
          </div>
          <div className="spy-face inside">
            <span className="spy-icon">🕵️</span>
            <b>{card.spy}</b>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Animals of the game, far enough apart in the list to differ in colour. */
const PLAYERS = [0, 4, 7, 11, 17].map((avatar, i) => ({
  animal: WHO_AVATARS[avatar],
  color: `hsl(${(avatar * 360) / WHO_AVATARS.length} 65% 72%)`,
  /** The middle of the circle, in % of the scene's width. */
  x: 10 + i * 20,
}));
const CHOSEN = PLAYERS[3]!;
const VOTERS = PLAYERS.filter((player) => player !== CHOSEN);

/** A question, and everybody's vote flies to one of the players. */
function WhoScene() {
  const t = useHomeTexts();
  return (
    <div className="scene scene-who" aria-hidden="true">
      <p className="who-question">{t.who.question}</p>
      {PLAYERS.map((player) => (
        <span
          key={player.x}
          className={player === CHOSEN ? 'who-player chosen' : 'who-player'}
          style={{ '--x': player.x, '--color': player.color } as CSSProperties}
        >
          {player.animal}
        </span>
      ))}
      {VOTERS.map(({ x, color }, i) => (
        <span
          key={x}
          className="who-vote"
          style={
            {
              '--x': x,
              '--color': color,
              '--way': CHOSEN.x - x,
              '--place': i - (VOTERS.length - 1) / 2, // in the row above the chosen one
              animationDelay: `${i * 140}ms`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

export const SCENES: Record<GameId, ComponentType> = { spy: SpyScene, who: WhoScene };
