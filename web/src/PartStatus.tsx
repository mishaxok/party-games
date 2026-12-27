import { useT } from './i18n';

/** Instead of a part of the site that is not there: still loading, or not to be had. */
export function PartStatus({ failed }: { failed: boolean }) {
  const t = useT();
  if (!failed) return <p className="muted hint">{t.loading}</p>;
  return (
    <>
      <p className="error" role="alert">
        {t.loadFailed}
      </p>
      <button type="button" className="primary" onClick={() => window.location.reload()}>
        {t.reload}
      </button>
    </>
  );
}
