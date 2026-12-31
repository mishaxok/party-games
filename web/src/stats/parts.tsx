// What the statistics of every game are made of.
import type { ReactNode } from 'react';
import { useStatsTexts } from './texts';

export interface Row {
  name: string;
  value: string;
  detail: string;
}

/** The heading part of a section's texts. */
export const head = ({ title, about, need }: { title: string; about: string; need?: string }) => ({ title, about, need });

export function Section(props: { icon: string; title: string; about: string; need?: string; rows: Row[] }) {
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

export function Rows({ rows }: { rows: Row[] }) {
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

export function NotEnough({ need }: { need?: ReactNode }): ReactNode {
  return <p className="muted">{useStatsTexts().notEnough}{need ? `: ${need}` : ''}.</p>;
}

/** Nothing has been played yet. */
export function Empty({ title, about, href }: { title: string; about: string; href: string }) {
  return (
    <section className="card stats-empty">
      <p className="stats-empty-icon" aria-hidden="true">🎲</p>
      <h2>{title}</h2>
      <p className="muted">{about}</p>
      <a className="button primary" href={href}>
        {useStatsTexts().play}
      </a>
    </section>
  );
}

/** The big numbers at the top. */
export function Summary({ numbers }: { numbers: { value: string | number; label: string }[] }) {
  return (
    <section className="card stats-summary" aria-label={useStatsTexts().summary}>
      {numbers.map(({ value, label }) => (
        <div key={label}>
          <b className="stats-big">{value}</b>
          <span className="muted">{label}</span>
        </div>
      ))}
    </section>
  );
}
