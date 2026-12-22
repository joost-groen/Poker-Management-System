export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const rad = (deg: number) => (deg * Math.PI) / 180;
/** Any angle to −180…180. */
export const wrap = (deg: number) => ((deg % 360) + 540) % 360 - 180;
export const gauss = (d: number, s: number) => Math.exp((-d * d) / (2 * s * s));
export const polar = (r: number, deg: number): [number, number] => [r * Math.cos(rad(deg)), r * Math.sin(rad(deg))];
/** Seat i of n, clockwise from the top. */
export const seat = (i: number, n: number) => -90 + (i * 360) / n;

/** The next round number (1, 2, 2.5, 5, 10 × 10ⁿ) at or above v: the money between two lines. */
export function nice(v: number): number {
  const p = 10 ** Math.floor(Math.log10(v));
  const m = v / p;
  return p * (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10);
}

/** Smooth curve through evenly spaced values that never overshoots a real one. */
export function smooth(y: number[]): (x: number) => number {
  const n = y.length;
  if (n < 2) return () => y[0] ?? 0;
  const d = y.slice(1).map((v, i) => v - y[i]);
  const m = y.map((_, i) => {
    if (i === 0) return d[0];
    if (i === n - 1) return d[n - 2];
    return d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  });
  return (x) => {
    if (x <= 0) return y[0];
    if (x >= n - 1) return y[n - 1];
    const k = Math.floor(x);
    const t = x - k;
    const a = t * t;
    const b = a * t;
    return (2 * b - 3 * a + 1) * y[k] + (b - 2 * a + t) * m[k] + (3 * a - 2 * b) * y[k + 1] + (b - a) * m[k + 1];
  };
}

/** Pushes labels apart until each has `gap` to the next, inside lo…hi. */
export function spread(ys: number[], gap: number, lo: number, hi: number): number[] {
  const o = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  for (let k = 0; k < 60 && o.length; k++) {
    for (let j = 1; j < o.length; j++) {
      const d = gap - (o[j].y - o[j - 1].y);
      if (d > 0) {
        o[j].y += d / 2;
        o[j - 1].y -= d / 2;
      }
    }
    o[0].y = Math.max(lo, o[0].y);
    o[o.length - 1].y = Math.min(hi, o[o.length - 1].y);
  }
  const r: number[] = [];
  for (const q of o) r[q.i] = q.y;
  return r;
}

/** Axis labels at least `gap` apart; the newest one always stays. */
export function sparse<T extends { x: number }>(ticks: T[], gap: number): T[] {
  const out: T[] = [];
  for (const q of [...ticks].reverse()) if (!out.length || out[out.length - 1].x - q.x >= gap) out.push(q);
  return out.reverse();
}
