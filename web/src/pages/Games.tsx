import { memo, useMemo, type MouseEvent } from 'react';
import type { GameSummary } from '../../../shared/types.ts';
import { prefetch } from '../api.ts';
import { Screen } from '../components/Icons.tsx';
import { ErrorLine, Page } from '../components/Layout.tsx';
import { MiniRing, nth, useRows } from '../components/Rows.tsx';
import { day, eur, longMonth, signed, weekday } from '../format.ts';
import { useT } from '../i18n.ts';
import { lines } from '../line/engine.ts';
import { At, Hero } from '../line/Hero.tsx';
import { Num } from '../line/Num.tsx';
import { calm, table } from '../line/shapes.ts';
import { useApi } from '../useApi.ts';

type Item = { month: string; count: number } | { game: GameSummary };

/** Newest first, with a heading per month. */
function byMonth(games: GameSummary[]): Item[] {
  const out: Item[] = [];
  let month: { month: string; count: number } | null = null;
  let key = -1;
  for (const game of games) {
    const d = new Date(game.startedAt);
    const k = d.getFullYear() * 12 + d.getMonth();
    if (k !== key || !month) {
      month = { month: longMonth(d), count: 0 };
      out.push(month);
      key = k;
    }
    if (!game.correctionGame) month.count++;
    out.push({ game });
  }
  return out;
}

export function Games() {
  const t = useT();
  const { data, error } = useApi<GameSummary[]>('/games', 15000);
  const live = data?.filter((g) => g.status === 'live') ?? [];
  const items = useMemo(() => byMonth(data?.filter((g) => g.status === 'closed') ?? []), [data]);
  const rows = useRows(items);
  const main = live[0];

  return (
    <Page title={t.games.title} className="split" actions={
      <>
        <a className="icon-btn mobile-only" href="#/tv" aria-label={t.nav.tv}><Screen /></a>
        <a className="text-btn" href="#/new">{t.newGame.title}</a>
      </>
    }>
      <div className="stage">
        <Hero height={302} scene={data && ((w, s) => (main
          ? { key: 'home', ...table(w, 150 * s, 102 * s, 40 * s, main.lines, main.buyIn) }
          : calm(w, 150 * s, 102 * s)))}>
          {(w, s) => (
            <>
              {main && (
                <>
                  <At x={w / 2} y={146 * s} a="c"><Num className="light" style={{ fontSize: 48 * s }} k="total" a="c" value={eur(main.onTable)} /></At>
                  <At x={w / 2} y={181 * s} a="c" className="muted s14"><span data-k="when" data-a="c">{day(main.startedAt)}</span></At>
                  <a className="over" href={`#/game/${main.id}`} onPointerDown={() => prefetch(`/games/${main.id}`)}
                    aria-label={`${t.games.live}, ${day(main.startedAt)}, ${eur(main.onTable)}`}
                    style={{ left: w / 2 - 140 * s, top: 10 * s, width: 280 * s, height: 280 * s }} />
                </>
              )}
              {data && !main && (
                <a className="over text" href="#/new" style={{ left: w / 2 - 102 * s, top: 48 * s, width: 204 * s, height: 204 * s }}>{t.newGame.title}</a>
              )}
            </>
          )}
        </Hero>
        {live.length > 1 && (
          <ul className="rows">
            {live.slice(1).map((g, i) => (
              <li key={g.id} style={nth(i)}>
                <a className="game-row" href={`#/game/${g.id}`}>
                  <MiniRing results={g.lines} />
                  <span>{weekday(g.startedAt)}</span>
                  <span className="muted">{t.games.live}</span>
                  <span className="big">{eur(g.onTable)}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flow">
        <ErrorLine error={error} />
        {items.length > 0 && (
          <ul className="rows" aria-label={t.games.history}>
            {rows.map((it, i) => ('month' in it
              ? <li key={it.month} className="group" style={nth(i)}><h2>{it.month}</h2><span>{t.stats.gamesN(it.count)}</span></li>
              : <Row key={it.game.id} g={it.game} i={i} />))}
          </ul>
        )}
      </div>
    </Page>
  );
}

/** The small ring of the row opens into the ring of the game. */
function openFrom(e: MouseEvent<HTMLAnchorElement>) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  const r = e.currentTarget.querySelector('.mini')!.getBoundingClientRect();
  lines.growFrom(r.left + r.width / 2, r.top + r.height / 2, 0.115);
}

const Row = memo(function Row({ g, i }: { g: GameSummary; i: number }) {
  const t = useT();
  return (
    <li style={nth(i)}>
      <a className="game-row" href={`#/game/${g.id}`} onClick={openFrom} onPointerDown={() => prefetch(`/games/${g.id}`)}>
        <MiniRing results={g.lines} />
        <span data-k={`gd${g.id}`}>{weekday(g.startedAt)}</span>
        <span className="muted ellipsis">{g.correctionGame ? t.common.correction : g.topName}</span>
        <span className="wide muted">{t.stats.playersN(g.playerCount)}</span>
        <span className="wide muted">{eur(g.buyins * g.buyIn)}</span>
        <span className="wide muted">{g.minutes === null ? '' : t.stats.duration(g.minutes)}</span>
        <span className="big">{g.topResult === null || g.correctionGame ? '' : signed(g.topResult)}</span>
      </a>
    </li>
  );
});
