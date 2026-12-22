import { clamp, gauss, lerp, nice, polar, rad, seat, smooth, spread, wrap } from './math.ts';
import { line, type Chord, type Dot, type Line, type Race } from './engine.ts';
import type { Tone } from './theme.ts';

// Geometry of every picture in the app, in pixels of the canvas it is drawn on. Money is always integer cents.
// Drawn for a 390 px wide phone and scaled from there.

export const GUTTER = 20;
export const scaleFor = (w: number) => clamp(w / 390, 0.82, 1.28);

interface Bump {
  /** Seat angle and height (negative = inwards). */
  a: number;
  h: number;
  /** Lift this many lines by `h` each, instead of fanning all of them out to `h`. */
  lines?: number;
  spread?: number;
  /** 0…1: heavier line at this seat. */
  weight?: number;
  /** −1…1: loss … win. */
  tint?: number;
}

/** The table: one unbroken line, `count` more around it, and a soft swell at every seat. */
export function ring(cx: number, cy: number, r: number, bumps: Bump[], count: number, ry = r): Line[] {
  const s0 = Math.min(10.5, (360 / Math.max(3, bumps.length)) * 0.215);
  return Array.from({ length: count + 1 }, (_, k) => line((t) => {
    const a = 90 + t * 360;
    let d = 0;
    let weight = 0;
    let tint = 0;
    for (const b of bumps) {
      const s = b.spread ?? s0;
      const off = wrap(a - b.a);
      const q = gauss(off, s);
      if (q < 0.002) continue;
      d += (b.lines === undefined ? (b.h * k) / count : b.h * Math.min(k, b.lines)) * q;
      weight = Math.max(weight, (b.weight ?? 0) * gauss(off, s * 1.25));
      if (k) tint += (b.tint ?? 0) * clamp(q * 1.5 - 0.22) * (0.45 + (0.55 * k) / count);
    }
    return [cx + Math.cos(rad(a)) * (r + d), cy + Math.sin(rad(a)) * (ry + d), weight, 1, clamp(tint, -1, 1)];
  }));
}

/** No data yet, or nothing going on: the ring at rest. */
export function calm(w: number, cy: number, r: number) {
  return { key: 'calm', lines: ring(w / 2, cy, r, [], 5), ring: [w / 2, cy] as [number, number] };
}

/**
 * A running table: one line is one buy-in a player still owes. Below zero the lines bend inwards, one for every
 * buy-in taken out as profit, five at most.
 */
export function table(w: number, cy: number, r: number, amp: number, debts: number[], buyIn: number, selected = -1) {
  const units = debts.map((d) => d / buyIn);
  const most = Math.max(5, ...units);
  const deepest = Math.max(1, ...units.map((v) => -v));
  const dent = Math.min(amp / most, (r * 0.19) / deepest);
  const cx = w / 2;
  return {
    lines: ring(cx, cy, r, units.map((v, i) => ({
      a: seat(i, units.length),
      h: v < 0 ? (dent * v) / Math.min(5, -v) : amp / most,
      lines: v < 0 ? Math.min(5, -v) : v,
      tint: v < 0 ? 1 : 0,
      weight: i === selected ? 1 : 0,
    })), Math.ceil(most)),
    ring: [cx, cy] as [number, number],
    /** How far a seat's inner label moves in to clear its dent. */
    dents: units.map((v) => (v < 0 ? dent * -v * 0.9 : 0)),
  };
}

/** Results around the table: winners swell out, losers in. */
export function outcome(w: number, cy: number, r: number, results: number[], { out = 30, dip = 27, only }: { out?: number; dip?: number; only?: number } = {}) {
  const most = Math.max(1, ...results.map(Math.abs));
  const heights = results.map((v) => ((v < 0 ? dip : out) * v) / most);
  const n = results.length;
  const cx = w / 2;
  const at = (i: number, extra: number): [number, number] => {
    const [x, y] = polar(r + extra, seat(i, n));
    return [cx + x, cy + y];
  };
  return {
    lines: ring(cx, cy, r, results.map((v, i) => ({
      a: seat(i, n),
      h: heights[i],
      weight: only === i ? 1 : 0,
      tint: only === undefined || only === i ? Math.sign(v) * (0.55 + (0.45 * Math.abs(v)) / most) : 0,
    })), 5),
    ring: [cx, cy] as [number, number],
    /** Where a payment touches the line. */
    touch: (i: number) => at(i, Math.min(0, heights[i])),
    /** Outside the swell of a seat. */
    outside: (i: number, gap: number) => at(i, Math.max(4, heights[i]) + gap),
  };
}

export function chord(key: string, touch: (i: number) => [number, number], from: number, to: number, n: number): Chord {
  return { key, from: touch(from), to: touch(to), angle: seat(to, n) };
}

/** Columns across the width; x runs past both edges so the base line never ends in view. */
function columns(w: number, n: number) {
  const width = (w - 2 * GUTTER) / n;
  const x = (i: number) => GUTTER + (i + 0.5) * width;
  return {
    width,
    x,
    at: (t: number, half: number, power: number): [number, number, number] => {
      const px = -14 + t * (w + 28);
      const i = clamp(Math.floor((px - GUTTER) / width), 0, n - 1);
      return [px, i, Math.exp(-((Math.abs((px - x(i)) / half)) ** power) * 0.7)];
    },
  };
}

/** The first three: 2 – 1 – 3, every line inside worth the same amount. */
export function podium(w: number, base: number, height: number, nets: number[]) {
  const order = [1, 0, 2].filter((i) => i < nets.length);
  const top = Math.max(1, nets[0]);
  const col = columns(w, order.length);
  const h = order.map((i) => (nets[i] > 0 ? Math.max(9, (height * nets[i]) / top) : 5));
  const step = nice(top / 7.5);
  const count = Math.max(1, Math.ceil(top / step - 0.001));
  return {
    order,
    x: col.x,
    width: col.width,
    top: h.map((v) => base - v),
    lines: Array.from({ length: count + 1 }, (_, k) => line((t) => {
      const [x, i, u] = col.at(t, Math.min(col.width * 0.4, 90), 12);
      const q = Math.min(((k * step) / top) * height, h[i]);
      return [x, base - q * u, 0, 1, k ? Math.sign(nets[order[i]]) * clamp(u * 2 - 0.6) * (0.4 + (0.6 * q) / h[i]) : 0];
    })),
  };
}

/** Months, quarters or weeks as plateaus; the lines under the edge are the scale. */
export function terrain(w: number, base: number, height: number, values: number[], selected: number) {
  const n = values.length;
  const most = Math.max(1, ...values);
  const step = nice(most / 7.5);
  const count = Math.max(1, Math.ceil(most / step - 0.001));
  const col = columns(w, n);
  return {
    x: col.x,
    width: col.width,
    top: values.map((v) => base - (height * v) / most),
    lines: Array.from({ length: count + 1 }, (_, k) => line((t) => {
      const [x, i, u] = col.at(t, Math.min(col.width * (n > 6 ? 0.36 : 0.38), 90), n > 6 ? 6 : 10);
      const on = selected === i;
      const dim = selected >= 0 && !on;
      const v = Math.min(k * step, values[i]);
      return [
        x, base - (v / most) * height * u,
        on && k * step >= values[i] ? 0.7 * clamp(u * 3 - 1) : 0,
        dim ? 1 - 0.62 * clamp(u * 4) : 1,
        k && !dim ? clamp(u * 2 - 0.6) * (0.35 + 0.65 * Math.min(1, (k * step) / Math.max(1, values[i]))) : 0,
      ];
    }, 'accent')),
  };
}

/** One player's games inside everyone's: the grey line is all games, the blue ones are theirs. */
export function presence(w: number, base: number, height: number, all: number[], theirs: number[]) {
  const n = all.length;
  const most = Math.max(1, ...all);
  const col = columns(w, n);
  const at = (t: number) => col.at(t, Math.min(col.width * (n > 6 ? 0.36 : 0.38), 90), n > 6 ? 6 : 10);
  return {
    x: col.x,
    width: col.width,
    top: all.map((v) => base - (v / most) * height),
    lines: [
      line((t) => {
        const [x, i, u] = at(t);
        return [x, base - (all[i] / most) * height * u, 0, 0.42, 0];
      }, 'accent'),
      ...[1, 2, 3].map((k) => line((t) => {
        const [x, i, u] = at(t);
        const v = (theirs[i] * k) / 3;
        return [x, base - (v / most) * height * u, 0, v ? 1 : 0.42, v ? clamp(u * 2 - 0.6) * (0.45 + (0.55 * v) / theirs[i]) : 0];
      }, 'accent')),
    ],
  };
}

/** A running total: the curve and nested fractions of it down to zero. */
export function balance(w: number, top: number, height: number, totals: number[]) {
  const n = Math.max(1, totals.length - 1);
  const lo = Math.min(0, ...totals);
  const hi = Math.max(0, ...totals);
  const y = (v: number) => top + ((hi - v) / (hi - lo || 1)) * height;
  const x = (i: number) => lerp(GUTTER, w - GUTTER, i / n);
  const at = smooth(totals);
  const blend = (hi - lo || 1) * 0.05;
  const end = totals[totals.length - 1];
  const dots: Dot[] = [{ key: 'end', x: x(totals.length - 1), y: y(end), r: 4.2, tone: end < 0 ? 'loss' : 'win' }];
  return {
    x,
    y,
    dots,
    lines: Array.from({ length: 5 }, (_, k) => line((t) => {
      const v = at(t * n);
      return [x(t * n), y((v * k) / 4), k === 4 ? 0.6 : 0, k === 0 ? 0.42 : k === 4 ? 1 : 0.62, k ? clamp(v / blend, -1, 1) * (k === 4 ? 1 : 0.75) : 0];
    })),
  };
}

export interface Followed {
  id: number;
  /** Which of the four race colours. */
  colour: number;
}

export const raceTone = (colour: number) => `h${colour}` as Tone;

/** Up to four balances against everyone else's. `totals` per player: index 0 is before the first game. */
export function race(w: number, top: number, base: number, totals: Map<number, number[]>, followed: Followed[], only: boolean, at: number, play: number, key: string) {
  const names = w > 460 ? 120 : 102;
  const x0 = GUTTER;
  const x1 = w - names;
  const shown = followed.filter((f) => totals.has(f.id));
  const games = (totals.values().next().value?.length ?? 1) - 1;
  let lo = 0;
  let hi = 0;
  for (const [id, t] of totals) {
    if (only && !shown.some((f) => f.id === id)) continue;
    for (const v of t) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  const x = (g: number) => lerp(x0, x1, g / (games || 1));
  const y = (v: number) => top + ((hi - v) / (hi - lo || 1)) * (base - top);
  const others = [...totals].filter(([id]) => !shown.some((f) => f.id === id));
  const crowd: Race['crowd'] = only ? null : {
    key: `${key}/${games}/${w}/${shown.map((f) => f.id).sort().join()}`,
    many: others.length > 30,
    path: () => {
      const p = new Path2D();
      const m = Math.min(games, 140);
      for (const [, t] of others) {
        for (let j = 0; j <= m; j++) p[j ? 'lineTo' : 'moveTo'](x((j / m) * games), y(t[Math.round((j / m) * games)]));
      }
      return p;
    },
  };
  return {
    x,
    x0,
    x1,
    /** Name labels at the right end, kept apart. */
    ends: spread(shown.map((f) => y(totals.get(f.id)![at])), 17, top, base),
    lines: shown.map((f) => {
      const curve = smooth(totals.get(f.id)!);
      return line((t) => [lerp(x0, x1, t), y(curve(t * games)), 0.75, 1, 1], raceTone(f.colour));
    }),
    race: { key, x0, x1, top, bottom: base, zero: y(0), games, at, play, crowd } satisfies Race,
  };
}

/** A streak or a count of wins inside one player's balance. `games` are positions from 1. */
export function run(w: number, top: number, height: number, totals: number[], games: number[], streak: boolean, losing: boolean) {
  const n = Math.max(1, totals.length - 1);
  const lo = Math.min(...totals);
  const hi = Math.max(...totals);
  const y = (v: number) => top + ((hi - v) / (hi - lo || 1)) * height;
  const x = (g: number) => lerp(24, w - 24, g / n);
  const curve = smooth(totals);
  const from = games[0] - 1;
  const to = games[games.length - 1];
  const dots: Dot[] = games.length > 40 ? [] : games.map((g, i) => ({ key: `w${i}`, x: x(g), y: y(totals[g]), r: streak ? 3.6 : 3, tone: losing ? 'loss' : 'win' }));
  return {
    dots,
    lines: [
      line((t) => [x(t * n), clamp(y(0), top, top + height), 0, 0.28, 0]),
      line((t) => {
        const g = t * n;
        const on = streak && g >= from && g <= to;
        return [x(g), y(curve(g)), on ? 1 : 0, 1, on ? (losing ? -1 : 1) : 0];
      }),
    ],
  };
}
