import { clamp, gauss, rad, wrap } from '../../line/math.ts';

// Small line drawings for Play, in the same hand as the big ring: nested lines with a swell where something happens.

const closed = (r: (a: number) => number) =>
  `M${Array.from({ length: 90 }, (_, j) => {
    const a = j * 4;
    const d = r(a);
    return `${(d * Math.cos(rad(a))).toFixed(1)} ${(d * Math.sin(rad(a))).toFixed(1)}`;
  }).join('L')}Z`;

const swells = (angles: number[], height: number, lines: number, radius = 33, width = 13) =>
  Array.from({ length: lines + 1 }, (_, k) => closed((a) => radius + angles.reduce((d, s) => d + ((height * k) / lines) * gauss(wrap(a - s), width), 0)));

const around = (n: number) => Array.from({ length: n }, (_, i) => 90 + (i * 360) / n);

/** Rows of the starting-hand grid: a mountain range seen from the side. */
const rows = Array.from({ length: 7 }, (_, k) => {
  const y = -26 + k * 9;
  return `M${Array.from({ length: 41 }, (_, j) => {
    const x = -44 + j * 2.2;
    return `${x.toFixed(1)} ${(y - (22 - k * 2.6) * gauss(x + 24 - k * 5, 9) * clamp(1.2 - k / 9)).toFixed(1)}`;
  }).join('L')}`;
});

const ART = {
  /** You against the table. */
  practice: swells([90], 15, 5, 32, 24),
  /** One idea inside the other. */
  learn: [10, 17, 24, 31, 38].map((r, k) => closed((a) => r + k * 1.7 * gauss(wrap(a + 90), 16))),
  friends: swells(around(6), 11, 4),
  chart: rows,
  drill: [6, 16, 26, 36].map((r) => closed(() => r)),
};

export function Art({ kind }: { kind: keyof typeof ART }) {
  return <svg className="o-art" viewBox="-50 -50 100 100" aria-hidden="true">{ART[kind].map((d, i) => <path key={i} d={d} />)}</svg>;
}

/** The higher the level, the more is going on around the table. */
export function LevelArt({ level }: { level: number }) {
  return <svg className="o-art" viewBox="-50 -50 100 100" aria-hidden="true">{swells(around(level + 2), 15, level + 1, 30, 15 - level).map((d, i) => <path key={i} d={d} />)}</svg>;
}
