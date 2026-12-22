import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { Game, GameSummary, LogEvent, Ranking } from '../../../shared/types.ts';
import { Info } from '../components/Info.tsx';
import { Close, Expand } from '../components/Icons.tsx';
import { Logo } from '../components/Logo.tsx';
import { ErrorLine } from '../components/Layout.tsx';
import { StepChart, type Point } from '../components/StepChart.tsx';
import { eur, fullDay, signed, time, tone } from '../format.ts';
import { dict, useT } from '../i18n.ts';
import { At, Hero } from '../line/Hero.tsx';
import { polar, seat } from '../line/math.ts';
import { Num } from '../line/Num.tsx';
import { chord, outcome, table } from '../line/shapes.ts';
import { SEATS, short, useEcho } from './Game.tsx';
import { useApi } from '../useApi.ts';

const POLL_MS = 4000;
const IDLE_MS = 3000;
const RECENT = 5;

/** Keeps the display on while TV mode is open (where the browser supports it). */
function useWakeLock() {
  useEffect(() => {
    const nav = navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> } };
    if (!nav.wakeLock) return;
    let lock: { release: () => Promise<void> } | null = null;
    const request = () => {
      if (document.visibilityState === 'visible') nav.wakeLock!.request('screen').then((l) => (lock = l), () => {});
    };
    request();
    document.addEventListener('visibilitychange', request);
    return () => {
      document.removeEventListener('visibilitychange', request);
      lock?.release().catch(() => {});
    };
  }, []);
}

/** True after a few seconds without mouse movement: controls fade and the cursor hides. */
function useIdle() {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let timer = setTimeout(() => setIdle(true), IDLE_MS);
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), IDLE_MS);
    };
    // A tap on a phone brings the controls back too (touch sends no pointermove without a drag).
    window.addEventListener('pointermove', wake);
    window.addEventListener('pointerdown', wake);
    window.addEventListener('keydown', wake);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointermove', wake);
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', wake);
    };
  }, []);
  return idle;
}

function useNow(everyMs: number) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}

function duration(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60000));
  return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')} h`;
}

/** Chips on the table after every logged action, starting with the opening buy-ins. */
function series(log: LogEvent[], buyIn: number): Point[] {
  const points: Point[] = [];
  let v = 0;
  for (const e of log) {
    v += e.type === 'buyin' ? buyIn : -buyIn;
    const t = new Date(e.createdAt).getTime();
    if (points.length && points[points.length - 1].t === t) points[points.length - 1].v = v;
    else points.push({ t, v });
  }
  return points;
}

/** Full-screen view for a TV: the current game (or a chosen one), refreshing itself. */
export default function Tv({ id }: { id: number | null }) {
  const t = useT();
  const idle = useIdle();
  const now = useNow(15000);
  useWakeLock();

  const games = useApi<GameSummary[]>(id ? null : '/games', POLL_MS * 3);
  // Without an id: the running game, else the most recent one.
  const gameId = id ?? games.data?.find((g) => g.status === 'live')?.id ?? games.data?.[0]?.id ?? null;
  const game = useApi<Game>(gameId ? `/games/${gameId}` : null, POLL_MS);
  const log = useApi<LogEvent[]>(gameId ? `/games/${gameId}/log` : null, POLL_MS);
  const ranking = useApi<Ranking>('/ranking', POLL_MS * 15);

  const g = game.data;
  useEcho(g);
  const points = useMemo(() => (g && log.data ? series(log.data, g.buyIn) : []), [g, log.data]);

  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };

  const clock = new Date(now).toLocaleTimeString(dict().locale, { hour: '2-digit', minute: '2-digit' });
  const empty = games.data?.length === 0 && !id;

  return (
    <main className={`tv ${idle ? 'idle' : ''}`}>
      <header className="tv-head">
        <span className="tv-brand"><Logo />Poker Bank</span>
        {g && (
          <>
            <span>{fullDay(g.startedAt)}</span>
            <span className="muted">
              {g.status === 'live' ? t.tv.playing(duration(now - new Date(g.firstAt ?? g.startedAt).getTime())) : t.tv.final}
            </span>
          </>
        )}
        <span className="grow" />
        <div className="tv-controls">
          <Info label={t.tv.aboutTv}>{t.tv.infoTv}</Info>
          {/* iPhone Safari has no fullscreen for pages; there the button would do nothing. */}
          {document.fullscreenEnabled && (
            <button className="icon-btn" type="button" aria-label={t.tv.fullscreen} onClick={fullscreen}><Expand /></button>
          )}
          <a className="icon-btn" href={gameId ? `#/game/${gameId}` : '#/'} aria-label={t.tv.exit}><Close /></a>
        </div>
        <span className="tv-clock">{clock}</span>
      </header>

      <ErrorLine error={games.error ?? game.error} />
      {empty && <p className="tv-empty muted">{t.tv.noGames}</p>}

      {g && (
        <div className="tv-body">
          <div className="tv-stage">{g.status === 'live' ? <LiveTable g={g} /> : <FinalTable g={g} />}</div>

          <aside className="tv-side">
            <div className="tv-facts">
              <span><span className="tv-label">{t.common.buyIn}</span><b>{eur(g.buyIn)}</b></span>
              <span><span className="tv-label">{t.game.boughtIn}</span><b><Num value={eur(g.totals.in)} /></b></span>
              <span><span className="tv-label">{t.game.cashedOut}</span><b><Num value={eur(g.totals.out)} /></b></span>
            </div>

            <div className="tv-chart">
              <StepChart
                points={points}
                end={g.status === 'live' ? now : new Date(g.closedAt ?? g.startedAt).getTime()}
                format={eur}
                formatTime={(ms) => time(new Date(ms).toISOString())}
                label={t.tv.chart}
                tableLabel={t.tv.chartTable}
                timeLabel={t.tv.time}
                valueLabel={t.common.onTable}
              />
            </div>

            {g.players.length > SEATS && (
              <ul className="tv-feed tv-all" style={{ '--cols': g.players.length > 18 ? 3 : 2 } as CSSProperties}>
                {g.players.map((p) => (
                  <li key={p.playerId}>
                    <span className="grow ellipsis">{p.name}</span>
                    {g.status === 'live'
                      ? <span className={p.debt < 0 ? 'win' : ''}>{eur(p.debt)}</span>
                      : <span className={tone(p.result ?? 0)}>{signed(p.result ?? 0)}</span>}
                  </li>
                ))}
              </ul>
            )}

            <section>
              <h2 className="tv-label">{g.status === 'live' ? t.tv.recent : t.game.transfers}</h2>
              <ul className="tv-feed">
                {g.status === 'live'
                  ? (log.data ?? []).slice(g.players.length > 18 ? -3 : -RECENT).reverse().map((e) => (
                    <li key={e.id}>
                      <span className="muted">{time(e.createdAt)}</span>
                      <span className="grow ellipsis">{e.name}</span>
                      <span>{e.type === 'buyin' ? '+' : '−'}{eur(g.buyIn)}</span>
                    </li>
                  ))
                  : g.transfers.map((tr, i) => (
                    <li key={i}>
                      <span className="grow ellipsis">{tr.from ? tr.fromName : t.common.correction} → {tr.to ? tr.toName : t.common.correction}</span>
                      <span>{eur(tr.amount)}</span>
                    </li>
                  ))}
              </ul>
            </section>

            {ranking.data && ranking.data.rows.length > 0 && g.players.length <= SEATS && (
              <section>
                <h2 className="tv-label">{t.tv.top}</h2>
                <ol className="tv-feed">
                  {ranking.data.rows.slice(0, 5).map((r, i) => (
                    <li key={r.playerId}>
                      <span className="muted">{i + 1}</span>
                      <span className="grow ellipsis">{r.name}</span>
                      <span className={tone(r.net)}>{signed(r.net)}</span>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </aside>
        </div>
      )}
    </main>
  );
}

function LiveTable({ g }: { g: Game }) {
  const t = useT();
  const n = g.players.length;
  const debts = g.players.map((p) => p.debt);
  const last = g.players.findIndex((p) => p.playerId === g.lastEvent?.playerId);
  return (
    <Hero fit height={380} scene={(w, s, h) => ({ key: `live${g.id}`, ...table(w, h / 2, 138 * s, 44 * s, debts, g.buyIn, last) })}>
      {(w, s, h) => {
        const { dents } = table(w, 0, 138 * s, 44 * s, debts, g.buyIn);
        return (
          <>
            <At x={w / 2} y={h / 2 - 4 * s} a="c"><Num className="light" style={{ fontSize: (n > 7 ? 40 : 44) * s }} k="total" a="c" value={eur(g.totals.onTable)} /></At>
            <At x={w / 2} y={h / 2 + 27 * s} a="c" className="muted" style={{ fontSize: 12 * s }}>{t.common.onTable}</At>
            {n <= SEATS && g.players.map((p, i) => {
              const [x, y] = polar((138 - (n > 7 ? 33 : 36)) * s - dents[i], seat(i, n));
              return (
                <At key={p.playerId} x={w / 2 + x} y={h / 2 + y} a="c" className={`seat ${i === last ? 'on' : ''}`} style={{ fontSize: (n > 9 ? 14 : n > 7 ? 16.5 : 18) * s }}>
                  <span className="seat-name">{short(p.name, 8)}</span>
                  <span className={p.debt < 0 ? 'win' : ''}>{eur(p.debt)}</span>
                </At>
              );
            })}
          </>
        );
      }}
    </Hero>
  );
}

function FinalTable({ g }: { g: Game }) {
  const n = g.players.length;
  const results = g.players.map((p) => p.result ?? 0);
  const at = (id: number) => g.players.findIndex((p) => p.playerId === id);
  const picture = (w: number, s: number, h: number) => outcome(w, h / 2, (n > SEATS ? 130 : 104) * s, results, { out: 30 * s, dip: 27 * s });
  return (
    <Hero fit height={370} scene={(w, s, h) => {
      const o = picture(w, s, h);
      return {
        key: `closed${g.id}`,
        ...o,
        chords: g.transfers.filter((x) => x.from && x.to).map((x) => chord(`${x.from}-${x.to}-${x.amount}`, o.touch, at(x.from), at(x.to), n)),
      };
    }}>
      {(w, s, h) => n <= SEATS && g.players.map((p, i) => {
        const [x, y] = picture(w, s, h).outside(i, 27 * s);
        return (
          <At key={p.playerId} x={w / 2 + (x - w / 2) * 1.06} y={y} a="c" className="seat-out" style={{ fontSize: 15 * s }}>
            <span className="seat-name">{short(p.name, 9)}</span>
            <span className={tone(p.result ?? 0)}>{signed(p.result ?? 0)}</span>
          </At>
        );
      })}
    </Hero>
  );
}
