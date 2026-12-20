import { lazy, Suspense } from 'react';
import { SpyApp } from './spy/SpyApp';

// Loaded only when opened: players of the Spy don't download the pack editor (and zod).
const PacksApp = lazy(() => import('./packs/PacksApp').then((m) => ({ default: m.PacksApp })));

/** Tiny router: /spy (and /spy/CODE) is the game, /packs is the player's own packs. */
export function App() {
  const path = window.location.pathname;
  if (/^\/packs\/?$/.test(path)) {
    return (
      <Suspense fallback={<main className="app"><p className="muted hint">Загружаем…</p></main>}>
        <PacksApp />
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
