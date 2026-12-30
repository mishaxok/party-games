import { useEffect, useState, type FormEvent } from 'react';
import { gameRoomPath, GAMES, ROOM_CODE_LENGTH, type GameId } from '@party/shared';
import { SITE_GAMES } from '../games';
import { useWhoTexts } from '../games/who/texts';
import { useT } from '../i18n';
import { loadSession } from '../room/session';
import { CATALOG } from './catalog';
import { parseRoomCode } from './roomCode';
import { SCENES } from './scenes';
import { useHomeTexts } from './texts';
import './home.css';

const GITHUB = 'https://github.com/mishaxok';
const REPOSITORY = `${GITHUB}/party-games`;
const STACK = 'TypeScript · React · Socket.IO · SQLite · Docker · GitHub Actions · Cloudflare Tunnel';

/**
 * A room by its code alone, whatever is played there: the server finds it by the code, and the page
 * then puts the right game into the address (RoomApp).
 */
const roomPath = (code: string) => gameRoomPath(GAMES[0], code);

/** The site's root: come in by a code, go back to one's room, choose a game. */
export function HomePage() {
  const t = useHomeTexts();
  const [saved] = useState(loadSession);

  useEffect(() => {
    document.title = t.title;
  }, [t]);

  return (
    <main className="app home">
      <header className="home-top">
        <h1>{t.title}</h1>
        <p className="muted">{t.about}</p>
      </header>

      {saved && (
        <section className="card home-back">
          <p>{t.inRoom(saved.code)}</p>
          <a className="button primary" href={roomPath(saved.code)}>
            {t.back}
          </a>
        </section>
      )}

      <JoinForm />

      <nav className="home-games" aria-label={t.games}>
        {GAMES.map(({ id }) => (
          <GameLink key={id} id={id} />
        ))}
      </nav>
      <a className="hint muted pack-link" href="/packs">
        {t.packs}
      </a>

      <footer className="card home-author">
        <h2>{t.author.hello}</h2>
        <p>{t.author.about}</p>
        <p className="home-links">
          <a href={GITHUB}>GitHub</a>
          <a href={REPOSITORY}>{t.author.source}</a>
          <a href={`${REPOSITORY}#infrastructure`}>{t.author.howItWorks}</a>
        </p>
        <p className="muted home-stack">{STACK}</p>
      </footer>
    </main>
  );
}

function JoinForm() {
  const t = useHomeTexts();
  const [typed, setTyped] = useState('');
  const [wrong, setWrong] = useState(false);

  function join(event: FormEvent) {
    event.preventDefault();
    const code = parseRoomCode(typed);
    if (code) window.location.assign(roomPath(code));
    else setWrong(true);
  }

  return (
    <form className="card home-join" onSubmit={join}>
      <label className="field">
        <span>{t.code}</span>
        <input
          className="code-input"
          value={typed}
          onChange={(e) => {
            // No maxLength: it would cut a pasted " ABCD" before the space is gone.
            setTyped(e.target.value.replace(/\s/g, '').slice(0, ROOM_CODE_LENGTH));
            setWrong(false);
          }}
          autoCapitalize="characters"
          autoComplete="off"
          enterKeyHint="go"
          spellCheck={false}
          placeholder="ABCD"
          aria-invalid={wrong}
        />
      </label>
      {wrong && (
        <p className="error" role="alert">
          {t.badCode}
        </p>
      )}
      <button type="submit" className="primary">
        {t.join}
      </button>
    </form>
  );
}

/** The whole card is the link. */
function GameLink({ id }: { id: GameId }) {
  const t = useHomeTexts();
  const { info, name } = SITE_GAMES[id];
  const title = name(useT());
  const { line, players, time, inside, note } = CATALOG[id](t, useWhoTexts());
  const Scene = SCENES[id];
  return (
    <a
      className="card home-game"
      href={info.path}
      draggable={false} // a mouse holding the scene would drag the link away
      aria-labelledby={`game-${id}`}
      aria-describedby={`about-${id}`}
    >
      <Scene />
      <h2 id={`game-${id}`}>{title}</h2>
      <div id={`about-${id}`} className="home-game-about">
        <p>{line}</p>
        <p className="home-facts">
          <span>👥 {players}</span>
          <span>⏱ {time}</span>
        </p>
        <p className="muted small">{inside.join(' · ')}</p>
        {note && <p className="muted small">{note}</p>}
      </div>
      <span className="button primary" aria-hidden="true">
        {t.play}
      </span>
    </a>
  );
}
