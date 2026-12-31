import { useEffect, useState, type ReactNode } from 'react';
import {
  companyStatsPath,
  gameRoomPath,
  gameStatsPath,
  GAMES,
  whoStatsPath,
  type CompanyStatsResponse,
  type GameId,
  type GameInfo,
  type WhoCompanyStatsResponse,
} from '@party/shared';
import { SITE_GAMES } from '../games';
import { useLang, useT } from '../i18n';
import { fetchStats } from './api';
import { SpyStats } from './SpyStats';
import { useStatsTexts } from './texts';
import { WhoStats } from './WhoStats';

type State<Data> = { kind: 'loading' } | { kind: 'not-found' } | { kind: 'offline' } | { kind: 'ready'; data: Data };

/** /spy/CODE/stats and /who/CODE/stats: a company's statistics, those of one game at a time, made for a phone. */
export function StatsPage({ gameId, code }: { gameId: GameId; code: string }) {
  const lang = useLang();
  const game = SITE_GAMES[gameId].info;
  if (gameId === 'who') {
    return (
      <Frame<WhoCompanyStatsResponse> game={game} code={code} from={whoStatsPath(code)}>
        {({ stats }) => <WhoStats code={code} stats={stats} />}
      </Frame>
    );
  }
  return (
    <Frame<CompanyStatsResponse> game={game} code={code} from={companyStatsPath(code, lang)}>
      {({ stats }) => <SpyStats code={code} stats={stats} />}
    </Frame>
  );
}

interface FrameProps<Data> {
  game: GameInfo;
  code: string;
  /** Where the server has them. */
  from: string;
  children: (data: Data) => ReactNode;
}

function Frame<Data extends { company: { name: string } }>({ game, code, from, children }: FrameProps<Data>) {
  const t = useStatsTexts();
  const [state, setState] = useState<State<Data>>({ kind: 'loading' });

  useEffect(() => {
    let current = true;
    fetchStats<Data>(from)
      .then((data) => current && setState(data === 'NOT_FOUND' ? { kind: 'not-found' } : { kind: 'ready', data }))
      .catch(() => current && setState({ kind: 'offline' }));
    return () => {
      current = false;
    };
  }, [from]);

  useEffect(() => {
    document.title = state.kind === 'ready' ? `${t.title} · ${state.data.company.name}` : t.title;
  }, [state, t]);

  return (
    <main className="app stats">
      <a className="back-link" href={gameRoomPath(game, code)}>
        {t.back(code)}
      </a>
      {state.kind === 'loading' && <p className="muted hint">{t.counting}</p>}
      {state.kind === 'not-found' && (
        <>
          <h1>{t.title}</h1>
          <p className="muted hint">{t.notFound(code)}</p>
        </>
      )}
      {state.kind === 'offline' && (
        <>
          <h1>{t.title}</h1>
          <p className="error">{t.offline}</p>
        </>
      )}
      {state.kind === 'ready' && (
        <>
          <h1>📊 {state.data.company.name}</h1>
          <GameSwitch current={game} code={code} />
          {children(state.data)}
        </>
      )}
    </main>
  );
}

/** A company plays more than one game: each has a page of its own. */
function GameSwitch({ current, code }: { current: GameInfo; code: string }) {
  const t = useT();
  return (
    <nav className="segmented" aria-label={useStatsTexts().games}>
      {GAMES.map((game) => (
        <a
          key={game.id}
          className={game.id === current.id ? 'button primary' : 'button'}
          aria-current={game.id === current.id ? 'page' : undefined}
          href={gameStatsPath(game, code)}
        >
          {SITE_GAMES[game.id].name(t)}
        </a>
      ))}
    </nav>
  );
}
