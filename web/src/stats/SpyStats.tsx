import { gameRoomPath, SPY, type CompanyStats } from '@party/shared';
import { useLang } from '../i18n';
import { decimal, hardestAndEasiest, percent, type StatsItem } from './format';
import { Empty, head, NotEnough, Rows, Section, Summary, type Row } from './parts';
import { useStatsTexts } from './texts';
import type { StatsTexts } from './texts/ru';

/** What a company's rounds of "Spy" say about its players (SPEC 4). */
export function SpyStats({ code, stats }: { code: string; stats: CompanyStats }) {
  const t = useStatsTexts();
  const lang = useLang();
  if (stats.rounds === 0) return <Empty title={t.noRounds} about={t.noRoundsAbout(code)} href={gameRoomPath(SPY, code)} />;

  const { hardest, easiest } = hardestAndEasiest(stats.items);
  return (
    <>
      <Summary
        numbers={[
          { value: stats.rounds, label: t.roundsPlayed(stats.rounds) },
          { value: percent(stats.spyWinRate ?? 0), label: t.spyWins },
        ]}
      />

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

function itemRow(t: StatsTexts, item: StatsItem): Row {
  return {
    name: item.mode === 'words' ? t.items.word(item.item) : item.item,
    value: percent(item.spyWinRate),
    detail: t.outOf(item.spyWins, item.rounds),
  };
}
