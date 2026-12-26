import { lazy, Suspense } from 'react';
import { useT } from './i18n';
import { SettingsButton } from './settings/SettingsButton';
import { SpyApp } from './spy/SpyApp';

// Loaded only when opened: players of the Spy don't download the pack editor (and zod).
const PacksApp = lazy(() => import('./packs/PacksApp').then((m) => ({ default: m.PacksApp })));
const StatsPage = lazy(() => import('./stats/StatsPage').then((m) => ({ default: m.StatsPage })));

function Loading() {
  return (
    <main className="app">
      <p className="muted hint">{useT().loading}</p>
    </main>
  );
}

/**
 * Tiny router: /spy (and /spy/CODE) is the game, /spy/CODE/stats a company's statistics,
 * /packs the player's own packs.
 */
export function App() {
  const path = window.location.pathname;
  const isGame = !/^\/packs\/?$|\/stats\/?$/.test(path); // the game has the "?" button in the corner
  return (
    <>
      <Page path={path} />
      <SettingsButton besideHelp={isGame} />
    </>
  );
}

function Page({ path }: { path: string }) {
  if (/^\/packs\/?$/.test(path)) {
    return (
      <Suspense fallback={<Loading />}>
        <PacksApp />
      </Suspense>
    );
  }
  const stats = /^\/spy\/([^/]+)\/stats\/?$/.exec(path);
  if (stats) {
    return (
      <Suspense fallback={<Loading />}>
        <StatsPage code={decodeURIComponent(stats[1]!).toUpperCase()} />
      </Suspense>
    );
  }
  const match = /^\/spy(?:\/([^/]+))?\/?$/.exec(path);
  if (!match) {
    window.location.replace('/spy');
    return null;
  }
  return <SpyApp codeFromUrl={match[1] ? decodeURIComponent(match[1]) : ''} />;
}
