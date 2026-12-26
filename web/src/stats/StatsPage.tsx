import { useEffect, useState, type ReactNode } from 'react';
import { spyRoomPath, type CompanyStats, type CompanyStatsResponse } from '@party/shared';
import { useLang } from '../i18n';
import { fetchCompanyStats } from './api';
import { decimal, hardestAndEasiest, percent, type StatsItem } from './format';
import { useStatsTexts } from './texts';
import type { StatsTexts } from './texts/ru';

type State =
  | { kind: 'loading' }
  | { kind: 'not-found' }
  | { kind: 'offline' }
  | { kind: 'ready'; data: CompanyStatsResponse };

/** /spy/CODE/stats: what a company's rounds say about its players (SPEC 4), made for a phone. */
export function StatsPage({ code }: { code: string }) {
  const t = useStatsTexts();
  const lang = useLang();
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    let current = true;
    fetchCompanyStats(code, lang)
      .then((data) => current && setState(data === 'NOT_FOUND' ? { kind: 'not-found' } : { kind: 'ready', data }))
      .catch(() => current && setState({ kind: 'offline' }));
    return () => {
      current = false;
    };
  }, [code, lang]);

  useEffect(() => {
    document.title = state.kind === 'ready' ? `${t.title} · ${state.data.company.name}` : t.title;
  }, [state, t]);

  return (
    <main className="app stats">
      <a className="back-link" href={spyRoomPath(code)}>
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
      {state.kind === 'ready' && <Stats name={state.data.company.name} code={code} stats={state.data.stats} />}
    </main>
  );
}

function Stats({ name, code, stats }: { name: string; code: string; stats: CompanyStats }) {
  const t = useStatsTexts();
  const lang = useLang();
  if (stats.rounds === 0) {
    return (
      <>
        <h1>📊 {name}</h1>
        <section className="card stats-empty">
          <p className="stats-empty-icon" aria-hidden="true">🎲</p>
          <h2>{t.noRounds}</h2>
          <p className="muted">{t.noRoundsAbout(code)}</p>
          <a className="button primary" href={spyRoomPath(code)}>
            {t.play}
          </a>
        </section>
      </>
    );
  }

  const { hardest, easiest } = hardestAndEasiest(stats.items);
  return (
    <>
      <h1>📊 {name}</h1>
      <section className="card stats-summary" aria-label={t.summary}>
        <div>
          <b className="stats-big">{stats.rounds}</b>
          <span className="muted">{t.roundsPlayed(stats.rounds)}</span>
        </div>
        <div>
          <b className="stats-big">{percent(stats.spyWinRate ?? 0)}</b>
          <span className="muted">{t.spyWins}</span>
        </div>
      </section>

      <Section
        icon="🕵️"
        {...head(t.spies)}
        rows={stats.spies.map((s) => ({ name: s.name, value: percent(s.winRate), detail: t.outOf(s.wins, s.rounds) }))}
      />
      <Section
        icon="🔎"
        {...head(t.detectives)}
        rows={stats.detectives.map((d) => ({ name: d.name, value: percent(d.accuracy), detail: t.outOf(d.onSpy, d.votes) }))}
      />
      <Section
        icon="🤨"
        {...head(t.suspects)}
        rows={stats.suspects.map((s) => ({
          name: s.name,
          value: decimal(s.perRound, lang),
          detail: t.suspects.detail(s.votesAgainst, s.rounds),
        }))}
      />
      <section className="card" aria-label={t.items.title}>
        <h2>🧩 {t.items.title}</h2>
        <p className="muted hint-left">{t.items.about}</p>
        {stats.items.length === 0 ? (
          <NotEnough need={t.items.need} />
        ) : (
          <>
            <h3>{t.items.forSpy}</h3>
            <Rows rows={hardest.map((item) => itemRow(t, item))} />
            {easiest.length > 0 && (
              <>
                <h3>{t.items.forCivilians}</h3>
                <Rows rows={easiest.map((item) => itemRow(t, item))} />
              </>
            )}
          </>
        )}
      </section>
      <Section
        icon="🎤"
        {...head(t.asked)}
        rows={stats.asked.map((a) => ({
          name: a.name,
          value: percent(a.share),
          detail: t.asked.detail(a.timesAsked),
        }))}
      />
    </>
  );
}

interface Row {
  name: string;
  value: string;
  detail: string;
}

/** The heading part of a section's texts. */
const head = ({ title, about, need }: { title: string; about: string; need?: string }) => ({ title, about, need });

function itemRow(t: StatsTexts, item: StatsItem): Row {
  return {
    name: item.mode === 'words' ? t.items.word(item.item) : item.item,
    value: percent(item.spyWinRate),
    detail: t.outOf(item.spyWins, item.rounds),
  };
}

function Section(props: { icon: string; title: string; about: string; need?: string; rows: Row[] }) {
  return (
    <section className="card" aria-label={props.title}>
      <h2>
        {props.icon} {props.title}
      </h2>
      <p className="muted hint-left">{props.about}</p>
      {props.rows.length > 0 ? <Rows rows={props.rows} /> : <NotEnough need={props.need} />}
    </section>
  );
}

function Rows({ rows }: { rows: Row[] }) {
  return (
    <ol className="stats-list">
      {rows.map((row) => (
        <li key={row.name}>
          <span className="stats-name">{row.name}</span>
          <b className="stats-value">{row.value}</b>
          <span className="muted stats-detail">{row.detail}</span>
        </li>
      ))}
    </ol>
  );
}

function NotEnough({ need }: { need?: ReactNode }): ReactNode {
  return <p className="muted">{useStatsTexts().notEnough}{need ? `: ${need}` : ''}.</p>;
}
