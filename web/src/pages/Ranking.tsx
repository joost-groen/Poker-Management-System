import { useMemo } from 'react';
import type { Ranking as RankingT, RankingRow } from '../../../shared/types.ts';
import { prefetch } from '../api.ts';
import { ErrorLine, Page } from '../components/Layout.tsx';
import { PeriodSwitch } from '../components/PeriodSwitch.tsx';
import { nth, Spine, spineScale, useRows } from '../components/Rows.tsx';
import { signed, tone } from '../format.ts';
import { useT } from '../i18n.ts';
import { At, Hero } from '../line/Hero.tsx';
import { clamp } from '../line/math.ts';
import { Num } from '../line/Num.tsx';
import { podium } from '../line/shapes.ts';
import { textWidth, useFont } from '../line/text.ts';
import { useWidth } from '../line/useWidth.ts';
import { periodQuery, usePeriod } from '../period.ts';
import { useApi } from '../useApi.ts';

const BASE = 250;
const HEIGHT = 158;
const GAP = 14;

export function Ranking() {
  const t = useT();
  const period = usePeriod();
  const { data, error } = useApi<RankingT>(`/ranking${periodQuery(period)}`);
  const rows = data?.rows ?? [];
  const nets = rows.slice(0, 3).map((r) => r.net);

  return (
    <Page title={t.ranking.title} className="split" actions={<PeriodSwitch />}>
      <div className="stage">
        <Hero height={rows.length || !data ? 290 : 302} scene={rows.length > 0 ? (w, s) => ({ key: `rank${period}`, ...podium(w, BASE * s, HEIGHT * s, nets) }) : null}>
          {(w, s) => {
            if (!rows.length) return data && <At x={w / 2} y={150 * s} a="c" className="muted">{t.ranking.empty}</At>;
            const g = podium(w, BASE * s, HEIGHT * s, nets);
            return g.order.map((i, c) => {
              const r = rows[i];
              const y = g.top[c];
              return (
                <div key={r.playerId}>
                  <At x={g.x(c)} y={y - (i ? 42 : 48)} a="c" className={i ? 's17' : 's20'}><span className="ellipsis podium-name" style={{ maxWidth: g.width - 4 }} data-k={`n${r.playerId}`} data-a="c">{r.name}</span></At>
                  <At x={g.x(c)} y={y - 18} a="c" className={`${i ? 's19' : 's24'} ${tone(r.net)}`}><Num k={`v${r.playerId}`} a="c" value={signed(r.net)} /></At>
                  <At x={g.x(c)} y={BASE * s + 22} a="c" className="muted s15">{i + 1}</At>
                  <a className="over" href={`#/player/${r.playerId}`} aria-label={`${i + 1}, ${r.name}, ${signed(r.net)}`} onPointerDown={() => prefetch(`/players/${r.playerId}`)}
                    style={{ left: g.x(c) - g.width / 2 + 3, width: g.width - 6, top: y - 60, height: BASE * s + 94 - y }} />
                </div>
              );
            });
          }}
        </Hero>
      </div>
      <div className="flow">
        <ErrorLine error={error} />
        {rows.length > 3 && <Rest key={period} rows={rows.slice(3)} />}
      </div>
    </Page>
  );
}

/** Everyone after the podium, along one line. */
function Rest({ rows }: { rows: RankingRow[] }) {
  const t = useT();
  const font = useFont();
  const [box, width] = useWidth<HTMLOListElement>();
  const shown = useRows(rows);
  const wide = width >= 560;
  const { name, value, scale } = useMemo(() => {
    const longest = (size: number, texts: string[]) => Math.ceil(Math.max(0, ...texts.map((x) => textWidth(x, size))));
    const value = longest(18, rows.map((r) => signed(r.net))) + 2;
    const name = clamp(longest(17, rows.map((r) => r.name)), 40, width * 0.36);
    // Rank, three gaps and, with room for it, three more columns.
    const spine = Math.max(40, width - 18 - name - value - 3 * GAP - (wide ? 200 + 3 * GAP : 0));
    return { name, value, scale: spineScale(rows.map((r) => r.net), spine) };
  }, [rows, width, wide, font]);

  return (
    <>
      {wide && (
        <div className="rank-row head" aria-hidden="true" style={{ gridTemplateColumns: columns(name, scale.width, value, wide) }}>
          <span /><span /><span /><span>{t.common.games}</span><span>{t.player.wins}</span><span>{t.ranking.avg}</span><span />
        </div>
      )}
      <ol className="rows spines" ref={box} start={4}>
        {width > 0 && shown.map((r, i) => (
          <li key={r.playerId} style={nth(i)}>
            <a className="rank-row" href={`#/player/${r.playerId}`} onPointerDown={() => prefetch(`/players/${r.playerId}`)}
              style={{ gridTemplateColumns: columns(name, scale.width, value, wide) }}>
              <span className="muted s15">{i + 4}</span>
              <span className="ellipsis" data-k={`n${r.playerId}`}>{r.name}</span>
              <Spine value={r.net} scale={scale} height={48} />
              {wide && <><span className="muted">{r.games}</span><span className="muted">{r.wins}</span><span className="muted">{signed(r.avg)}</span></>}
              <span className={`big ${tone(r.net)}`} data-k={`v${r.playerId}`} data-a="r">{signed(r.net)}</span>
            </a>
          </li>
        ))}
      </ol>
    </>
  );
}

const columns = (name: number, spine: number, value: number, wide: boolean) =>
  `18px ${name}px ${spine}px ${wide ? '56px 56px 88px ' : ''}${value}px`;
