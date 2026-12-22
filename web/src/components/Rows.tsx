import { memo, startTransition, useEffect, useState, type CSSProperties } from 'react';
import { returning } from '../router.ts';
import { clamp, gauss, nice, rad, seat, wrap } from '../line/math.ts';

/** Rows rendered with the page itself; the rest follow right after, so a long list never delays the first frame. */
const FIRST = 24;

export function useRows<T>(items: T[]): T[] {
  const [all, setAll] = useState(items.length <= FIRST || returning());
  useEffect(() => {
    if (!all) startTransition(() => setAll(true));
  }, [all]);
  return all ? items : items.slice(0, FIRST);
}

/** Rows come in one after the other; only the ones that can be on screen need a delay. */
export const nth = (i: number) => (i < 16 ? ({ '--i': i } as CSSProperties) : undefined);

/** A game as its own small table: who won and who lost, at the same seats as on the game's page. */
export const MiniRing = memo(function MiniRing({ results }: { results: number[] }) {
  const most = Math.max(1, ...results.map(Math.abs));
  const n = results.length;
  const s = Math.min(16, (360 / n) * 0.22);
  const points: string[] = [];
  for (let j = 0; j < 60; j++) {
    const a = j * 6;
    let r = 9.5;
    results.forEach((v, i) => (r += ((5.4 * v) / most) * gauss(wrap(a - seat(i, n)), s)));
    points.push(`${(r * Math.cos(rad(a))).toFixed(1)} ${(r * Math.sin(rad(a))).toFixed(1)}`);
  }
  return <svg className="mini" viewBox="-16 -16 32 32" aria-hidden="true"><path d={`M${points.join('L')}Z`} /></svg>;
});

const PROFILE = Array.from({ length: 25 }, (_, j) => {
  const d = (j - 12) / 12;
  return [d / 2, Math.exp(-((Math.abs(d) / 0.5) ** 6) * 0.7)] as const;
});

export interface Scale {
  /** Pixels per cent, and where zero is. */
  px: number;
  zero: number;
  width: number;
  step: number;
}

/** One scale for a whole list: winners run to the right of zero, losers to the left. */
export function spineScale(values: number[], width: number): Scale {
  const lo = Math.max(0, ...values.map((v) => -v));
  const hi = Math.max(0, ...values);
  const px = (width - 4) / (lo + hi || 1);
  return { px, zero: 2 + lo * px, width, step: nice(Math.max(1, lo, hi) / 6) };
}

/**
 * One row of the long line down a list: it leaves zero, runs out to the result and comes back. Every line inside is
 * the same amount of money.
 */
export const Spine = memo(function Spine({ value, scale, height }: { value: number; scale: Scale; height: number }) {
  const { px, zero, width, step } = scale;
  const size = Math.abs(value);
  const count = Math.ceil(size / step - 0.001);
  const side = Math.sign(value);
  const paths = Array.from({ length: count }, (_, k) => {
    const reach = side * Math.min((k + 1) * step, size) * px;
    return `M${PROFILE.map(([d, u]) => `${(zero + reach * u).toFixed(1)} ${((d + 0.5) * height).toFixed(1)}`).join('L')}`;
  });
  const flat = size * px < 1;
  return (
    <svg className={`spine ${side < 0 ? 'neg' : 'pos'}`} width={width} height={height} aria-hidden="true">
      <path className="zero" d={`M${zero} 0V${height}`} />
      <g style={{ transformOrigin: `${zero}px 0` }}>
        {paths.map((d, k) => (
          <path key={k} d={d} className={k === count - 1 ? 'edge' : ''} stroke={flat ? undefined : `url(#${side < 0 ? 'fade-loss' : 'fade-win'})`} />
        ))}
      </g>
    </svg>
  );
});

/** Shared by all spines: lines leave zero quietly and gain colour towards the result. */
export const SpineDefs = () => (
  <svg width="0" height="0" className="defs" aria-hidden="true">
    <linearGradient id="fade-win"><stop offset="0" /><stop offset=".5" /></linearGradient>
    <linearGradient id="fade-loss" x1="1" x2="0"><stop offset="0" /><stop offset=".5" /></linearGradient>
  </svg>
);

/** How often each range of results happened, as hills either side of zero. */
export function Hills({ bars, height = 96 }: { bars: { key: string; label: string; count: number; side: number }[]; height?: number }) {
  const most = Math.max(1, ...bars.map((b) => b.count));
  const step = Math.max(1, nice(most / 5));
  return (
    <ul className="hills">
      {bars.map((b) => {
        const lines = Math.ceil(b.count / step - 0.001);
        return (
          <li key={b.key} className={b.side < 0 ? 'neg' : b.side > 0 ? 'pos' : ''}>
            <span className="hills-count">{b.count || ''}</span>
            <svg viewBox={`0 0 100 ${height}`} height={height} preserveAspectRatio="none" aria-hidden="true">
              {Array.from({ length: lines + 1 }, (_, k) => {
                const top = (Math.min(k * step, b.count) / most) * (height - 4);
                return (
                  <path key={k} className={k === 0 ? 'zero' : k === lines ? 'edge' : ''} vectorEffect="non-scaling-stroke"
                    d={`M${Array.from({ length: 41 }, (_, j) => {
                      const x = j * 2.5;
                      const u = Math.exp(-((Math.abs(x - 50) / 38) ** 10) * 0.7);
                      return `${x} ${(height - 1 - top * clamp(u)).toFixed(1)}`;
                    }).join('L')}`} />
                );
              })}
            </svg>
            <span className="hills-label">{b.label}</span>
          </li>
        );
      })}
    </ul>
  );
}
