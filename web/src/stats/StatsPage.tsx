import { useEffect, useState, type ReactNode } from 'react';
import { MIN_SAMPLE, spyRoomPath, type CompanyStats, type CompanyStatsResponse } from '@party/shared';
import { plural, VOTES } from '../spy/plural';
import { fetchCompanyStats } from './api';
import { decimal, hardestAndEasiest, percent, type StatsItem } from './format';

const ROUNDS = ['раунд', 'раунда', 'раундов'] as const;
const TIMES = ['раз', 'раза', 'раз'] as const;

type State =
  | { kind: 'loading' }
  | { kind: 'not-found' }
  | { kind: 'offline' }
  | { kind: 'ready'; data: CompanyStatsResponse };

/** /spy/CODE/stats: what a company's rounds say about its players (SPEC 4), made for a phone. */
export function StatsPage({ code }: { code: string }) {
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    let current = true;
    fetchCompanyStats(code)
      .then((data) => current && setState(data === 'NOT_FOUND' ? { kind: 'not-found' } : { kind: 'ready', data }))
      .catch(() => current && setState({ kind: 'offline' }));
    return () => {
      current = false;
    };
  }, [code]);

  useEffect(() => {
    document.title = state.kind === 'ready' ? `Статистика · ${state.data.company.name}` : 'Статистика';
  }, [state]);

  return (
    <main className="app stats">
      <a className="back-link" href={spyRoomPath(code)}>
        ← В комнату {code}
      </a>
      {state.kind === 'loading' && <p className="muted hint">Считаем… ⏳</p>}
      {state.kind === 'not-found' && (
        <>
          <h1>Статистика</h1>
          <p className="muted hint">Компании с кодом {code} нет: её удалили, или в коде ошибка.</p>
        </>
      )}
      {state.kind === 'offline' && (
        <>
          <h1>Статистика</h1>
          <p className="error">Сервер не ответил — обнови страницу чуть позже.</p>
        </>
      )}
      {state.kind === 'ready' && <Stats name={state.data.company.name} code={code} stats={state.data.stats} />}
    </main>
  );
}

function Stats({ name, code, stats }: { name: string; code: string; stats: CompanyStats }) {
  if (stats.rounds === 0) {
    return (
      <>
        <h1>📊 {name}</h1>
        <section className="card stats-empty">
          <p className="stats-empty-icon" aria-hidden="true">🎲</p>
          <h2>Раундов пока нет</h2>
          <p className="muted">
            Сыграйте хотя бы один раунд в комнате {code} — и здесь появится, кто лучший шпион, кто вычисляет
            шпиона и кого чаще всех спрашивают.
          </p>
          <a className="button primary" href={spyRoomPath(code)}>
            Играть
          </a>
        </section>
      </>
    );
  }

  const { hardest, easiest } = hardestAndEasiest(stats.items);
  return (
    <>
      <h1>📊 {name}</h1>
      <section className="card stats-summary" aria-label="Итоги">
        <div>
          <b className="stats-big">{stats.rounds}</b>
          <span className="muted">{plural(stats.rounds, ROUNDS)} сыграно</span>
        </div>
        <div>
          <b className="stats-big">{percent(stats.spyWinRate ?? 0)}</b>
          <span className="muted">побед шпиона</span>
        </div>
      </section>

      <Section
        icon="🕵️"
        title="Лучшие шпионы"
        about="Как часто игрок побеждает, когда он шпион."
        need={`нужно хотя бы ${MIN_SAMPLE} ${plural(MIN_SAMPLE, ROUNDS)} шпионом`}
        rows={stats.spies.map((s) => ({ name: s.name, value: percent(s.winRate), detail: `${s.wins} из ${s.rounds}` }))}
      />
      <Section
        icon="🔎"
        title="Лучшие сыщики"
        about="Какая доля голосов мирного попала в настоящего шпиона."
        need={`нужно хотя бы ${MIN_SAMPLE} ${plural(MIN_SAMPLE, VOTES)} мирным`}
        rows={stats.detectives.map((d) => ({ name: d.name, value: percent(d.accuracy), detail: `${d.onSpy} из ${d.votes}` }))}
      />
      <Section
        icon="🤨"
        title="Под подозрением"
        about="Сколько голосов против игрока в среднем за раунд."
        need={`нужно хотя бы ${MIN_SAMPLE} ${plural(MIN_SAMPLE, ROUNDS)}`}
        rows={stats.suspects.map((s) => ({
          name: s.name,
          value: decimal(s.perRound),
          detail: `${s.votesAgainst} ${plural(s.votesAgainst, VOTES)} за ${s.rounds} ${plural(s.rounds, ROUNDS)}`,
        }))}
      />
      <section className="card" aria-label="Сложные и лёгкие">
        <h2>🧩 Сложные и лёгкие</h2>
        <p className="muted hint-left">Как часто шпион побеждает с этой локацией или словом.</p>
        {stats.items.length === 0 ? (
          <NotEnough need={`каждую нужно сыграть хотя бы ${MIN_SAMPLE} ${plural(MIN_SAMPLE, TIMES)}`} />
        ) : (
          <>
            <h3>Шпиону проще всего</h3>
            <Rows rows={hardest.map(itemRow)} />
            {easiest.length > 0 && (
              <>
                <h3>Мирным проще всего</h3>
                <Rows rows={easiest.map(itemRow)} />
              </>
            )}
          </>
        )}
      </section>
      <Section
        icon="🎤"
        title="Кого спрашивают"
        about="Сколько вопросов досталось игроку и какая это доля от всех."
        rows={stats.asked.map((a) => ({
          name: a.name,
          value: percent(a.share),
          detail: `${a.timesAsked} ${plural(a.timesAsked, TIMES)}`,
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

function itemRow(item: StatsItem): Row {
  return {
    name: item.mode === 'words' ? `${item.item} (слово)` : item.item,
    value: percent(item.spyWinRate),
    detail: `${item.spyWins} из ${item.rounds}`,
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
  return <p className="muted">Пока мало данных{need ? `: ${need}` : ''}.</p>;
}
