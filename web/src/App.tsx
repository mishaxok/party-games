import { SpyApp } from './spy/SpyApp';

/** Tiny router: the platform has one game so far. */
export function App() {
  const match = /^\/spy(?:\/([^/]+))?\/?$/.exec(window.location.pathname);
  if (!match) {
    window.location.replace('/spy');
    return null;
  }
  return <SpyApp codeFromUrl={match[1] ? decodeURIComponent(match[1]) : ''} />;
}
