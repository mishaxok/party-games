import { useState } from 'react';
import { gameRoomPath, MIN_SAMPLE, WHO, type WhoCompanyStats } from '@party/shared';
import { useWhoTexts } from '../games/who/texts';
import { percent } from './format';
import { Empty, NotEnough, Rows, Summary } from './parts';
import { useStatsTexts } from './texts';

/** A company of ten makes up to 90 pairs: the page starts with the best ones. */
const PAIRS_SHOWN = 10;

/** What a company's trips say about its players: the titles of all time, and who knows whom. */
export function WhoStats({ code, stats }: { code: string; stats: WhoCompanyStats }) {
  const t = useStatsTexts().who;
  if (stats.trips === 0) return <Empty title={t.noTrips} about={t.noTripsAbout(code)} href={gameRoomPath(WHO, code)} />;

  const titles = stats.players.reduce((sum, player) => sum + titlesOf(player), 0);
  return (
    <>
      <Summary
        numbers={[
          { value: stats.trips, label: t.tripsPlayed(stats.trips) },
          { value: titles, label: t.titlesGiven(titles) },
        ]}
      />
      <Titles players={stats.players} />
      <Knowing pairs={stats.knowing} />
    </>
  );
}

type Player = WhoCompanyStats['players'][number];
const titlesOf = (player: Player) => player.titles.reduce((sum, { times }) => sum + times, 0);

function Titles({ players }: { players: Player[] }) {
  const t = useStatsTexts().who;
  const texts = useWhoTexts().titles;
  return (
    <section className="card" aria-label={t.titles.title}>
      <h2>🏅 {t.titles.title}</h2>
      <p className="muted hint-left">{t.titles.about}</p>
      <ol className="stats-list">
        {players.map((player) => (
          <li key={player.name}>
            <span className="stats-name">{player.name}</span>
            <b className="stats-value">{titlesOf(player)}</b>
            <span className="muted stats-detail">{t.titles.detail(player.trips)}</span>
            {player.titles.length > 0 && (
              <ul className="stats-titles">
                {player.titles.map(({ title, times }) => (
                  <li key={title}>
                    {texts[title].icon} {texts[title].name}
                    {times > 1 && <b> ×{times}</b>}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

function Knowing({ pairs }: { pairs: WhoCompanyStats['knowing'] }) {
  const { who: t, outOf } = useStatsTexts();
  const [all, setAll] = useState(false);
  const shown = all ? pairs : pairs.slice(0, PAIRS_SHOWN);
  return (
    <section className="card" aria-label={t.knowing.title}>
      <h2>🔮 {t.knowing.title}</h2>
      <p className="muted hint-left">{t.knowing.about}</p>
      {pairs.length === 0 ? (
        <NotEnough need={t.knowing.need(MIN_SAMPLE)} />
      ) : (
        <Rows
          rows={shown.map((pair) => ({
            name: `${pair.name} → ${pair.about}`,
            value: percent(pair.accuracy),
            detail: outOf(pair.guessed, pair.guesses),
          }))}
        />
      )}
      {shown.length < pairs.length && (
        <button type="button" onClick={() => setAll(true)}>
          {t.knowing.showAll(pairs.length)}
        </button>
      )}
    </section>
  );
}
