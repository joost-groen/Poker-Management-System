import { memo, useMemo, useState, type FormEvent } from 'react';
import { Scrub } from '../components/Scrub.tsx';
import type { Player, PlayerDetail, PlayerGame, Ranking } from '../../../shared/types.ts';
import { api, errorText, prefetch, useAdmin } from '../api.ts';
import { Info } from '../components/Info.tsx';
import { Pencil } from '../components/Icons.tsx';
import { ErrorLine, Figure, Page } from '../components/Layout.tsx';
import { Hills, nth, Spine, spineScale, useRows, type Scale } from '../components/Rows.tsx';
import { day, eur, percent, signed, tone } from '../format.ts';
import { useT, type Dict } from '../i18n.ts';
import { avgPlace, avgRebuys, histogram, roi, streaks, volatility, winRate } from '../insights.ts';
import { At, Hero } from '../line/Hero.tsx';
import { Num } from '../line/Num.tsx';
import { balance, GUTTER } from '../line/shapes.ts';
import { textWidth, useFont } from '../line/text.ts';
import { useWidth } from '../line/useWidth.ts';
import { backTo } from '../router.ts';
import { useApi } from '../useApi.ts';

export function PlayerPage({ id }: { id: number }) {
  const t = useT();
  const admin = useAdmin();
  const { data, setData, error, setError } = useApi<PlayerDetail>(`/players/${id}`);
  const ranking = useApi<Ranking>('/ranking');
  const [editing, setEditing] = useState<string | null>(null);
  const [at, setAt] = useState<number | null>(null);

  const rename = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const p = await api<Player>(`/players/${id}`, 'PATCH', { name: editing });
      setData((d) => d && { ...d, name: p.name });
      setEditing(null);
      setError(null);
    } catch (err) {
      setError(errorText(err));
    }
  };

  const s = data?.stats;
  const games = data?.games ?? [];
  // Oldest first, as a running total; correction games move it like any other.
  const totals = useMemo(() => {
    let sum = 0;
    return [0, ...[...games].reverse().map((g) => (sum += g.result))];
  }, [games]);
  const place = ranking.data ? ranking.data.rows.findIndex((r) => r.playerId === id) : -1;
  const focus = at !== null && at > 0 ? games[games.length - at] : null;
  const shown = at === null ? (s?.net ?? 0) : totals[at];

  const drag = (w: number) => (x: number) => setAt(Math.round(Math.min(1, Math.max(0, (x - GUTTER) / (w - 2 * GUTTER))) * (totals.length - 1)));

  return (
    <Page back={backTo('/ranking', /^\/stats/, /^\/game\//, /^\/settings/)} className="split" title={editing === null
      ? <h1><span data-k={`n${id}`}>{data?.name ?? ranking.data?.rows.find((r) => r.playerId === id)?.name ?? ''}</span></h1>
      : (
        <form className="line gap grow" onSubmit={rename}>
          <input className="field grow" aria-label={t.player.name} maxLength={40} autoFocus value={editing} onChange={(e) => setEditing(e.target.value)} />
          <button className="text-btn" type="submit">{t.common.save}</button>
          <button className="text-btn muted" type="button" onClick={() => setEditing(null)}>{t.common.cancel}</button>
        </form>
      )}
      actions={editing === null && (
        <>
          {data?.archived ? <span className="muted s15">{t.player.archived}</span>
            : place >= 0 && <span className="muted s15">{t.player.rankOf(place + 1, ranking.data!.rows.length)}</span>}
          {data && admin && <button className="icon-btn end" type="button" aria-label={t.player.rename} onClick={() => setEditing(data.name)}><Pencil /></button>}
        </>
      )}>
      <div className="stage">
        <Hero height={290} scene={data && games.length > 0 ? (w, k) => ({ key: `player${id}`, ...balance(w, 100 * k, 150 * k, totals) }) : null}>
          {(w, k) => data && (games.length === 0
            ? <At x={w / 2} y={150 * k} a="c" className="muted">{t.ranking.empty}</At>
            : (
              <>
                <At x={19} y={50 * k} className={tone(shown)}><Num className="light s50" k={`v${id}`} value={signed(shown)} /></At>
                {at !== null && (
                  <>
                    <At x={w - GUTTER} y={39 * k} a="r" className="s15">{focus ? day(focus.startedAt) : t.stats.start}</At>
                    {focus && <At x={w - GUTTER} y={62 * k} a="r" className={`s15 ${tone(focus.result)}`}>{signed(focus.result)}</At>}
                    <Cursor w={w} k={k} totals={totals} at={at} />
                  </>
                )}
                <Scrub label={t.player.balanceChart} value={at ?? totals.length - 1} max={totals.length - 1} text={`${focus ? day(focus.startedAt) : t.stats.start}, ${signed(shown)}`}
                  onMove={drag(w)} onStep={(n) => setAt(n)} onEnd={() => setAt(null)} style={{ left: 0, right: 0, top: 84 * k, height: 190 * k }} />
              </>
            ))}
        </Hero>
        {data && games.length > 0 && <Figures data={data} />}
      </div>

      <div className="flow">
        <ErrorLine error={error} />
        {games.length > 1 && <Results games={games} />}
        {games.length > 0 && <GameList games={games} />}
      </div>
    </Page>
  );
}

function Cursor({ w, k, totals, at }: { w: number; k: number; totals: number[]; at: number }) {
  const g = balance(w, 100 * k, 150 * k, totals);
  return <span className="cursor" style={{ transform: `translate(${g.x(at)}px, ${g.y(totals[at])}px)` }} aria-hidden="true" />;
}

function Figures({ data }: { data: PlayerDetail }) {
  const t = useT();
  const s = data.stats!;
  const games = data.games.filter((g) => !g.correction);
  const run = streaks(games);
  const one = (v: number) => v.toLocaleString(t.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  if (!games.length) return null;
  return (
    <div className="figures">
      <Figure label={t.common.games} value={String(s.games)} />
      <Figure label={t.player.average} value={signed(s.avg)} />
      <Figure label={t.player.wins} value={String(s.wins)} info={<Info label={t.player.aboutWins}>{t.player.infoWins}</Info>} />
      <Figure label={t.player.best} value={signed(s.best)} />
      <Figure label={t.player.worst} value={signed(s.worst)} />
      <Figure label={t.player.winRate} value={percent(winRate(games))} info={<Info label={t.player.aboutWinRate}>{t.player.infoWinRate}</Info>} />
      <Figure label={t.player.roi} value={percent(roi(games), true)} info={<Info label={t.player.aboutRoi}>{t.player.infoRoi}</Info>} />
      <Figure label={t.player.rebuys} value={one(avgRebuys(games))} />
      <Figure label={t.player.avgPlace} value={one(avgPlace(games))} />
      <Figure label={t.player.attendance} value={`${data.attendance.played}/${data.attendance.total}`} info={<Info label={t.player.aboutAttendance}>{t.player.infoAttendance}</Info>} />
      <Figure label={t.player.swing} value={games.length > 1 ? `±${eur(Math.round(volatility(games) / 100) * 100)}` : '–'} info={<Info label={t.player.aboutSwing}>{t.player.infoSwing}</Info>} />
      <Figure label={t.player.current} value={run.current > 0 ? `+${run.current}` : run.current < 0 ? `−${-run.current}` : '0'} info={<Info label={t.player.aboutCurrent}>{t.player.infoCurrent}</Info>} />
      <Figure label={t.player.winStreak} value={String(run.wins)} />
      <Figure label={t.player.lossStreak} value={String(run.losses)} />
    </div>
  );
}

function bars(games: PlayerGame[], t: Dict) {
  return histogram(games, 7).map((b) => ({
    key: `${b.lo}/${b.hi}`,
    // The edge further from zero names the range.
    label: b.lo === b.hi ? eur(0) : signed(b.hi <= 0 ? b.lo : b.hi),
    full: b.lo === b.hi ? t.player.breakEven : t.player.range(signed(b.lo), signed(b.hi)),
    count: b.count,
    side: b.lo === b.hi ? 0 : b.hi <= 0 ? -1 : 1,
  }));
}

function Results({ games }: { games: PlayerGame[] }) {
  const t = useT();
  const evenings = useMemo(() => bars(games.filter((g) => !g.correction), t), [games, t]);
  return (
    <section>
      <h2 className="cap">{t.player.results}<Info label={t.player.aboutResults}>{t.player.infoResults}</Info></h2>
      <Hills bars={evenings} />
    </section>
  );
}

function GameList({ games }: { games: PlayerGame[] }) {
  const t = useT();
  const font = useFont();
  const [box, width] = useWidth<HTMLUListElement>();
  const shown = useRows(games);
  const wide = width >= 560;
  const { date, value, scale } = useMemo(() => {
    const date = Math.ceil(Math.max(...games.map((g) => textWidth(day(g.startedAt), 16)))) + 2;
    const value = Math.ceil(Math.max(...games.map((g) => textWidth(signed(g.result), 18)))) + 2;
    return { date, value, scale: spineScale(games.map((g) => g.result), Math.max(40, width - date - value - 32 - (wide ? 200 + 32 : 0))) };
  }, [games, width, wide, font]);
  return (
    <ul className="rows spines" ref={box} aria-label={t.common.games}>
      {width > 0 && shown.map((g, i) => <GameRow key={g.gameId} g={g} i={i} scale={scale} wide={wide} columns={`${date}px ${scale.width}px ${wide ? '130px 70px ' : ''}${value}px`} />)}
    </ul>
  );
}

const GameRow = memo(function GameRow({ g, i, scale, wide, columns }: { g: PlayerGame; i: number; scale: Scale; wide: boolean; columns: string }) {
  const t = useT();
  return (
    <li style={nth(i)}>
      <a className={`result-row ${g.correction ? 'muted' : ''}`} href={`#/game/${g.gameId}`} style={{ gridTemplateColumns: columns }} onPointerDown={() => prefetch(`/games/${g.gameId}`)}>
        <span className="mid" data-k={`gd${g.gameId}`}>{day(g.startedAt)}</span>
        <Spine value={g.result} scale={scale} height={46} />
        {wide && <><span className="muted">{g.correction ? t.common.correction : t.common.buyins(g.buyins)}</span><span className="muted">{g.correction ? '' : `${g.place}/${g.field}`}</span></>}
        <span className={`big ${tone(g.result)}`}>{signed(g.result)}</span>
      </a>
    </li>
  );
});
