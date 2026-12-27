import type { ComponentType } from 'react';
import { GAMES, parseGamePath } from '@party/shared';
import { SITE_GAMES } from './games';
import { part, usePart, type Part } from './part';
import { PartStatus } from './PartStatus';
import { RoomApp } from './room/RoomApp';
import { SettingsButton } from './settings/SettingsButton';

// Loaded only when opened: players don't download the pack editor (and zod).
const packsPage: Part<ComponentType> = part('packs', () => import('./packs/PacksApp').then((m) => m.PacksApp));
const statsPage: Part<ComponentType<{ code: string }>> = part('stats', () => import('./stats/StatsPage').then((m) => m.StatsPage));

function LazyPage<Props extends object>({ page, props }: { page: Part<ComponentType<Props>>; props: Props }) {
  const { value: Loaded, failed } = usePart(page);
  if (Loaded) return <Loaded {...props} />;
  return (
    <main className="app">
      <PartStatus failed={failed} />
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
  if (/^\/packs\/?$/.test(path)) return <LazyPage page={packsPage} props={{}} />;
  const route = parseGamePath(path);
  if (!route) {
    window.location.replace(GAMES[0].path);
    return null;
  }
  const code = decodeURIComponent(route.code);
  if (route.stats) return <LazyPage page={statsPage} props={{ code: code.toUpperCase() }} />;
  return <RoomApp games={SITE_GAMES} pageGame={SITE_GAMES[route.game.id]} codeFromUrl={code} />;
}
