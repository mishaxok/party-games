import { lazy, Suspense } from 'react';
import { GAMES, parseGamePath } from '@party/shared';
import { useT } from './i18n';
import { RoomApp } from './room/RoomApp';
import { SettingsButton } from './settings/SettingsButton';
import { spyScreens } from './spy/screens';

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
  const route = parseGamePath(path);
  if (!route) {
    window.location.replace(GAMES[0].path);
    return null;
  }
  const code = decodeURIComponent(route.code);
  if (route.stats) {
    return (
      <Suspense fallback={<Loading />}>
        <StatsPage code={code.toUpperCase()} />
      </Suspense>
    );
  }
  return <RoomApp game={spyScreens} codeFromUrl={code} />;
}
