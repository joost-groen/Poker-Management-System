import { clamp, gauss, lerp, rad, wrap } from './math.ts';
import { css, reducedMotion, rgb, type Rgb, type Tone } from './theme.ts';

// Everything the app draws is the same few lines. A scene says where they should be; the engine moves them there
// with springs, so a table turns into a podium and a podium into a balance curve without a cut.

/** Points per line, minus one. */
export const POINTS = 420;
const T = 5; // target: x, y, weight, opacity, tint
const S = 10; // state: x, y, weight, opacity, vx, vy, vweight, vopacity, tint, vtint

export interface Line {
  points: Float64Array;
  /** What a tint of +1 looks like; −1 is always the loss colour. */
  hue: Tone;
}

export interface Dot {
  key: string;
  x: number;
  y: number;
  r: number;
  tone: Tone;
}

/** A payment inside the ring, from one seat to another. */
export interface Chord {
  key: string;
  from: [number, number];
  to: [number, number];
  /** Seat angle of the receiver, who answers with a small bump. */
  angle: number;
}

export interface Race {
  key: string;
  x0: number;
  x1: number;
  top: number;
  bottom: number;
  zero: number;
  /** Games shown; the playhead runs from 0 to this. */
  games: number;
  at: number;
  /** Seconds for a whole run, 0 when it stands still. */
  play: number;
  /** Everyone who is not followed, as one quiet path. */
  crowd: { key: string; path: () => Path2D; many: boolean } | null;
  onStep?: (game: number) => void;
}

export interface Scene {
  key: string;
  lines: Line[];
  ring?: [number, number];
  dots?: Dot[];
  chords?: Chord[];
  race?: Race;
}

/** A line from `at(t)` for t in 0…1, returning x, y, weight, opacity and tint. */
export function line(at: (t: number) => readonly number[], hue: Tone = 'win'): Line {
  const points = new Float64Array((POINTS + 1) * T);
  for (let j = 0; j <= POINTS; j++) {
    const p = at(j / POINTS);
    const o = j * T;
    points[o] = p[0];
    points[o + 1] = p[1];
    points[o + 2] = p[2] ?? 0;
    points[o + 3] = p[3] ?? 1;
    points[o + 4] = p[4] ?? 0;
  }
  return { points, hue };
}

interface Spring { [k: string]: number }
/** Moves o[k] towards t[k]; returns how far it still is from rest. */
function spring(o: Spring, v: Spring, t: Spring, stiffness: number, damping: number, dt: number): number {
  let m = 0;
  for (const k in t) {
    const a = (t[k] - o[k]) * stiffness - (v[k] ?? 0) * damping;
    v[k] = (v[k] ?? 0) + a * dt;
    o[k] += v[k] * dt;
    m = Math.max(m, Math.abs(t[k] - o[k]), Math.abs(v[k]) * 0.05);
  }
  return m;
}

interface MovingDot { x: number; y: number; r: number; v: Spring; to: Dot; wait: number; gone: boolean }

export class Lines {
  /** Heavier lines for pictures read from across a room. */
  thick = 1;
  private ctx: CanvasRenderingContext2D | null = null;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private frame = 0;
  private last = 0;

  private state: Float64Array[] = [];
  private hues: { now: Rgb; to: Tone }[] = [];
  private target: Line[] = [];
  private ring: [number, number] | null = null;
  private dots = new Map<string, MovingDot>();
  private chords: (Chord & { hit: boolean })[] = [];
  private chordKey = '';
  private chordTime = 0;
  private kicks: { t: number; angle: number; amp: number }[] = [];
  private ghost: { state: Float64Array[]; hues: { now: Rgb }[]; alpha: number } | null = null;
  private race: Race | null = null;
  private raceOn = false;
  private playing = 0;
  private r = { head: 0, show: 0, zero: 0, crowd: 1 };
  private rv: Spring = {};
  private crowdPath: { key: string; path: Path2D } | null = null;
  private origin: { x: number; y: number; scale: number } | null = null;
  key = '';

  attach(ctx: CanvasRenderingContext2D, width: number, height: number, dpr: number) {
    this.ctx = ctx;
    this.width = width;
    this.height = height;
    this.dpr = dpr;
  }

  detach(ctx: CanvasRenderingContext2D) {
    if (this.ctx !== ctx) return;
    this.ctx = null;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  /** A tapped row is about to open into the next picture. */
  get pending() {
    return this.origin !== null;
  }

  /** The next scene grows out of a small ring at this point of the window (a row that was tapped). */
  growFrom(x: number, y: number, scale: number) {
    this.origin = { x, y, scale };
  }

  /** Forget the lines, e.g. when the canvas shows something unrelated. */
  reset() {
    this.state = [];
    this.key = '';
    this.dots.clear();
    this.chordKey = '';
  }

  /** `box` is where the canvas is in the window. */
  aim(scene: Scene, box?: { left: number; top: number }) {
    const fresh = this.state.length === 0;
    const moved = scene.key !== this.key;
    this.key = scene.key;
    const n = scene.lines.length;
    this.ring = scene.ring ?? null;

    const chords = scene.chords ?? [];
    const chordKey = scene.key + chords.map((c) => c.key).join();
    if (chordKey !== this.chordKey) {
      this.chords = chords.map((c) => ({ ...c, hit: false }));
      this.chordTime = 0;
      this.chordKey = chordKey;
    } else {
      this.chords.forEach((c, i) => Object.assign(c, chords[i]));
    }

    if (this.origin && !fresh && scene.ring && scene.key !== 'calm') {
      const x = this.origin.x - (box?.left ?? 0);
      const y = this.origin.y - (box?.top ?? 0);
      const { scale } = this.origin;
      const [cx, cy] = scene.ring;
      this.ghost = { state: this.state, hues: this.hues.slice(), alpha: 1 };
      this.state = scene.lines.map(({ points }) => {
        const s = new Float64Array((POINTS + 1) * S);
        for (let j = 0; j <= POINTS; j++) {
          s[j * S] = x + (points[j * T] - cx) * scale;
          s[j * S + 1] = y + (points[j * T + 1] - cy) * scale;
          s[j * S + 2] = points[j * T + 2];
          s[j * S + 3] = points[j * T + 3];
        }
        return s;
      });
      this.dots.clear();
    }
    // A picture that is still loading (the ring at rest) keeps the origin for the real one.
    if (scene.key !== 'calm') this.origin = null;

    // More lines than before split off the existing ones; surplus lines fade where they are (see step).
    const had = Math.min(this.target.length || this.state.length, this.state.length);
    while (this.state.length < n) {
      const s = new Float64Array((POINTS + 1) * S);
      const src = had ? this.state[this.state.length % had] : null;
      const { points } = scene.lines[this.state.length];
      for (let j = 0; j <= POINTS; j++) {
        s[j * S] = src ? src[j * S] : points[j * T];
        s[j * S + 1] = src ? src[j * S + 1] : points[j * T + 1];
        s[j * S + 2] = src ? 0 : points[j * T + 2];
        s[j * S + 3] = src ? 0 : points[j * T + 3];
        s[j * S + 8] = src ? src[j * S + 8] : points[j * T + 4];
      }
      this.state.push(s);
    }
    this.target = scene.lines;

    // A line changes its hue at once while it is untinted, and blends otherwise.
    scene.lines.forEach(({ hue }, l) => {
      const s = this.state[l];
      const tinted = [60, 150, 210, 300].some((j) => Math.abs(s[j * S + 8]) >= 0.08);
      if (!this.hues[l] || fresh || !tinted) this.hues[l] = { now: [...rgb(hue)], to: hue };
      else this.hues[l].to = hue;
    });

    this.aimRace(scene.race ?? null);

    const seen = new Set<string>();
    (scene.dots ?? []).forEach((d, i) => {
      seen.add(d.key);
      let o = this.dots.get(d.key);
      if (!o) this.dots.set(d.key, (o = { x: d.x, y: d.y, r: fresh ? d.r : 0, v: {}, to: d, wait: 0, gone: false }));
      o.to = d;
      o.gone = false;
      o.wait = moved && !fresh ? 0.3 + i * 0.03 : 0;
    });
    for (const [k, o] of this.dots) {
      if (seen.has(k)) continue;
      o.gone = true;
      o.wait = 0;
    }
    this.run();
  }

  private aimRace(race: Race | null) {
    if (race) {
      const starting = !this.raceOn || race.key !== this.race?.key;
      if (starting) {
        this.r.head = race.play ? 0 : race.at;
        this.playing = race.play;
        if (!this.raceOn) this.r.zero = race.zero;
      } else if (!race.play) {
        this.playing = 0;
      }
      if (this.r.show < 0.02) {
        this.r.zero = race.zero;
        this.r.crowd = race.crowd ? 1 : 0;
      }
      this.race = race;
      if (race.crowd && race.crowd.key !== this.crowdPath?.key) this.crowdPath = { key: race.crowd.key, path: race.crowd.path() };
    }
    this.raceOn = race !== null;
  }

  /** Pushes the ring outwards (or inwards) at an angle; it swings back by itself. */
  kick(angle: number, amp: number, alternate = false) {
    if (!this.ring || reducedMotion.matches) return;
    const n = this.state.length;
    this.state.forEach((s, l) => {
      if (l >= this.target.length) return;
      const v = amp * (l / Math.max(1, n - 1)) * (alternate && l % 2 ? -1 : 1);
      for (let j = 0; j <= POINTS; j++) {
        const a = 90 + (j / POINTS) * 360;
        const q = gauss(wrap(a - angle), 13);
        if (q < 0.02) continue;
        s[j * S + 4] += Math.cos(rad(a)) * v * q;
        s[j * S + 5] += Math.sin(rad(a)) * v * q;
      }
    });
    this.run();
  }

  /** A kick that travels around the ring in both directions. */
  wave(angle: number, amp: number) {
    if (reducedMotion.matches) return;
    if (this.kicks.length) {
      this.kicks = [];
      amp *= 0.35;
    }
    for (let i = 0; i <= 20; i++) {
      const t = 0.05 + i * 0.026;
      const a = amp * (1 - i / 26);
      this.kicks.push({ t, angle: angle + i * 9, amp: a });
      if (i) this.kicks.push({ t, angle: angle - i * 9, amp: a });
    }
    this.run();
  }

  /** Repaint without moving anything (new colours, new canvas). */
  repaint() {
    this.hues.forEach((h) => (h.now = [...rgb(h.to)]));
    this.paint();
  }

  private run() {
    if (!this.ctx) return;
    if (reducedMotion.matches) {
      this.step(0, true);
      this.paint();
      return;
    }
    // Paint now: a canvas that was just mounted must not flash empty for a frame.
    this.paint();
    if (this.frame) return;
    this.last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.04, Math.max(0.001, (now - this.last) / 1000));
      this.last = now;
      const n = Math.max(1, Math.round(dt / 0.008));
      let m = 0;
      for (let i = 0; i < n; i++) m = this.step(dt / n, false);
      this.paint();
      this.frame = m > 0.04 && this.ctx ? requestAnimationFrame(tick) : 0;
    };
    this.frame = requestAnimationFrame(tick);
  }

  private step(dt: number, snap: boolean): number {
    let m = 0;
    if (this.kicks.length && !snap) {
      const due: typeof this.kicks = [];
      this.kicks = this.kicks.filter((k) => (k.t -= dt) > 0 || (due.push(k), false));
      for (const k of due) this.kick(k.angle, k.amp);
      m = 1;
    }
    const n = this.target.length;
    this.state.forEach((s, l) => {
      const gone = l >= n;
      const target = this.target[n ? l % n : 0]?.points;
      if (!target) return;
      const K = 165 - (l % 7) * 17;
      const C = 2 * Math.sqrt(K) * 0.67;
      const fadeK = gone ? 300 : 160;
      const fadeC = gone ? 35 : 25;
      for (let j = 0; j <= POINTS; j++) {
        const o = j * S;
        const t = j * T;
        const opacity = gone ? 0 : target[t + 3];
        const tint = gone ? 0 : target[t + 4];
        if (snap) {
          s[o] = target[t];
          s[o + 1] = target[t + 1];
          s[o + 2] = target[t + 2];
          s[o + 3] = opacity;
          s[o + 4] = s[o + 5] = s[o + 6] = s[o + 7] = s[o + 9] = 0;
          s[o + 8] = tint;
          continue;
        }
        s[o + 4] += ((target[t] - s[o]) * K - s[o + 4] * C) * dt;
        s[o] += s[o + 4] * dt;
        s[o + 5] += ((target[t + 1] - s[o + 1]) * K - s[o + 5] * C) * dt;
        s[o + 1] += s[o + 5] * dt;
        s[o + 6] += ((target[t + 2] - s[o + 2]) * 220 - s[o + 6] * 30) * dt;
        s[o + 2] += s[o + 6] * dt;
        s[o + 7] += ((opacity - s[o + 3]) * fadeK - s[o + 7] * fadeC) * dt;
        s[o + 3] += s[o + 7] * dt;
        s[o + 9] += ((tint - s[o + 8]) * 90 - s[o + 9] * 19) * dt;
        s[o + 8] += s[o + 9] * dt;
        const e = Math.max(
          Math.abs(target[t] - s[o]), Math.abs(target[t + 1] - s[o + 1]), Math.abs(s[o + 4]) * 0.04, Math.abs(s[o + 5]) * 0.04,
          Math.abs(target[t + 2] - s[o + 2]) * 2, Math.abs(opacity - s[o + 3]) * 2, Math.abs(tint - s[o + 8]) * 2,
        );
        if (e > m) m = e;
      }
      const h = this.hues[l];
      if (h) {
        const to = rgb(h.to);
        for (let i = 0; i < 3; i++) h.now[i] = snap ? to[i] : h.now[i] + (to[i] - h.now[i]) * Math.min(1, dt * 9);
      }
    });
    while (this.state.length > n && (snap || faded(this.state[this.state.length - 1]))) this.state.pop();

    for (const [k, o] of this.dots) {
      const r = o.gone ? 0 : o.to.r;
      if (snap) Object.assign(o, { x: o.to.x, y: o.to.y, r, v: {} });
      else if (o.wait > 0) {
        o.wait -= dt;
        m = 1;
      } else {
        m = Math.max(m, spring(o as unknown as Spring, o.v, { x: o.to.x, y: o.to.y }, 190, 21, dt), spring(o as unknown as Spring, o.v, { r }, 170, 22, dt) * 2);
      }
      if (o.gone && o.r < 0.15) this.dots.delete(k);
    }
    if (this.ghost) {
      this.ghost.alpha -= dt / 0.2;
      if (this.ghost.alpha <= 0 || snap) this.ghost = null;
      m = 1;
    }
    return Math.max(m, this.stepRace(dt, snap), this.stepChords(dt, snap));
  }

  private stepChords(dt: number, snap: boolean): number {
    if (!this.chords.length) return 0;
    this.chordTime = snap ? 99 : this.chordTime + dt;
    this.chords.forEach((c, k) => {
      if (c.hit || this.chordTime <= 1.07 + k * 0.13) return;
      c.hit = true;
      if (!snap) this.kick(c.angle, 150);
    });
    return this.chordTime < 1.35 + this.chords.length * 0.13 ? 1 : 0;
  }

  private stepRace(dt: number, snap: boolean): number {
    const { race, r, rv } = this;
    if (!race) return 0;
    let m = 0;
    const show = this.raceOn ? 1 : 0;
    const crowd = race.crowd ? 1 : 0;
    if (snap) {
      Object.assign(r, { show, zero: race.zero, crowd, head: race.at });
      this.playing = 0;
    } else {
      m = Math.max(
        spring(r, rv, { show }, 110, 20, dt) * 3,
        spring(r, rv, { crowd }, 130, 23, dt) * 3,
        spring(r, rv, { zero: race.zero }, 130, 20, dt),
      );
      if (this.playing && this.raceOn) {
        m = 1;
        if (r.show > 0.7) {
          r.head = Math.min(race.games, r.head + (dt * race.games) / this.playing);
          if (r.head >= race.games) this.playing = 0;
          race.onStep?.(Math.round(r.head));
        }
      } else {
        m = Math.max(m, spring(r, rv, { head: race.at }, 190, 27, dt) * 2);
      }
    }
    if (!this.raceOn && r.show < 0.02) {
      this.race = null;
      this.rv = {};
      r.show = 0;
    }
    return m;
  }

  private paint() {
    const x = this.ctx;
    if (!x) return;
    x.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    x.clearRect(0, 0, this.width, this.height);
    x.lineJoin = 'round';
    const { race, r } = this;
    const show = race ? clamp(r.show) : 0;
    const head = race ? lerp(race.x0, race.x1, clamp(r.head / (race.games || 1))) : null;
    if (this.ghost) this.ghost.state.forEach((s, l) => this.stroke(x, s, this.ghost!.hues[l]?.now, null, 0, Math.max(0, this.ghost!.alpha)));
    if (race) this.paintField(x, race, show, head!);
    this.state.forEach((s, l) => this.stroke(x, s, this.hues[l]?.now, head, show));
    if (race) this.paintHeads(x, race, show, head!);
    this.paintChords(x);
    for (const o of this.dots.values()) {
      if (o.r < 0.1) continue;
      disc(x, o.x, o.y, o.r + 2.2, css('bg'));
      disc(x, o.x, o.y, o.r, css(o.to.tone));
    }
  }

  /** The quiet part of the race: everyone else, the zero line and the playhead. */
  private paintField(x: CanvasRenderingContext2D, race: Race, show: number, head: number) {
    const crowd = clamp(this.r.crowd);
    if (this.crowdPath && crowd > 0.01) {
      const dim = race.crowd?.many ? 0.75 : 1;
      x.lineWidth = 1;
      for (const [a, b, alpha] of [[race.x0 - 4, head, 0.3], [head, race.x1 + 4, 0.1]]) {
        if (b <= a) continue;
        x.save();
        x.beginPath();
        x.rect(a, race.top - 20, b - a, race.bottom - race.top + 40);
        x.clip();
        x.strokeStyle = css('ink', alpha * dim * show * crowd);
        x.stroke(this.crowdPath.path);
        x.restore();
      }
    }
    x.fillStyle = css('ink', 0.22 * show);
    x.fillRect(race.x0, this.r.zero - 0.5, race.x1 - race.x0, 1);
    x.fillStyle = css('ink', 0.5 * show);
    x.fillRect(head - 0.5, race.top - 10, 1, race.bottom - race.top + 20);
  }

  private paintHeads(x: CanvasRenderingContext2D, race: Race, show: number, head: number) {
    if (!this.raceOn) return;
    const j = clamp((head - race.x0) / (race.x1 - race.x0 || 1)) * POINTS;
    const a = Math.floor(j);
    const b = Math.min(POINTS, a + 1);
    this.target.forEach((_, l) => {
      const s = this.state[l];
      const px = lerp(s[a * S], s[b * S], j - a);
      const py = lerp(s[a * S + 1], s[b * S + 1], j - a);
      disc(x, px, py, 6.4 * show, css('bg'));
      disc(x, px, py, 4.4 * show, `rgb(${this.hues[l].now.map(Math.round)})`);
    });
  }

  private paintChords(x: CanvasRenderingContext2D) {
    if (!this.ring) return;
    const [cx, cy] = this.ring;
    this.chords.forEach((c, k) => {
      const u = clamp((this.chordTime - 0.45 - k * 0.13) / 0.75);
      const e = u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
      if (!e) return;
      const mx = lerp(cx, (c.from[0] + c.to[0]) / 2, 0.42);
      const my = lerp(cy, (c.from[1] + c.to[1]) / 2, 0.42);
      const at = (t: number): [number, number] => [
        (1 - t) ** 2 * c.from[0] + 2 * (1 - t) * t * mx + t * t * c.to[0],
        (1 - t) ** 2 * c.from[1] + 2 * (1 - t) * t * my + t * t * c.to[1],
      ];
      const g = x.createLinearGradient(...c.from, ...c.to);
      g.addColorStop(0.1, css('loss'));
      g.addColorStop(0.9, css('win'));
      x.strokeStyle = g;
      x.lineCap = 'round';
      x.lineWidth = 1.2 * this.thick;
      x.beginPath();
      x.moveTo(...c.from);
      for (let i = 1; i <= 34; i++) x.lineTo(...at((e * i) / 34));
      x.stroke();
      const [hx, hy] = at(e);
      disc(x, hx, hy, u < 1 ? 2.6 : 3.2, css('win'));
    });
  }

  /** One line, in as few strokes as its weight, tint and opacity allow. */
  private stroke(x: CanvasRenderingContext2D, s: Float64Array, hue: Rgb = rgb('win'), cut: number | null, show: number, alpha = 1) {
    const ink = rgb('ink');
    const loss = rgb('loss');
    const style = (j: number) => {
      const a = j * S;
      const b = a + S;
      let o = clamp((s[a + 3] + s[b + 3]) / 2) * alpha;
      if (cut !== null && s[a] > cut) o *= 1 - 0.72 * show;
      return Math.round(o * 16) * 10000 + Math.round(clamp((s[a + 2] + s[b + 2]) / 2) * 8) * 100 + Math.round(clamp((s[a + 8] + s[b + 8]) / 2, -1, 1) * 12) + 12;
    };
    for (let j = 0; j < POINTS;) {
      const c = style(j);
      let e = j + 1;
      while (e < POINTS && style(e) === c) e++;
      const o = Math.floor(c / 10000);
      if (o) {
        const weight = Math.floor((c % 10000) / 100);
        const tint = ((c % 100) - 12) / 12;
        const to = tint < 0 ? loss : hue;
        const u = Math.abs(tint);
        const mix = (i: number) => Math.round(ink[i] + (to[i] - ink[i]) * u);
        x.lineCap = o === 16 || e - j >= 40 ? 'round' : 'butt';
        x.strokeStyle = `rgba(${mix(0)},${mix(1)},${mix(2)},${o / 16})`;
        x.lineWidth = (1 + (1.4 * weight) / 8 + 0.35 * u) * this.thick;
        x.beginPath();
        x.moveTo(s[j * S], s[j * S + 1]);
        for (let i = j + 1; i <= e; i++) x.lineTo(s[i * S], s[i * S + 1]);
        x.stroke();
      }
      j = e;
    }
  }
}

function faded(s: Float64Array) {
  for (let o = 3; o < s.length; o += S) if (s[o] >= 0.03) return false;
  return true;
}

function disc(x: CanvasRenderingContext2D, cx: number, cy: number, r: number, fill: string) {
  if (r <= 0) return;
  x.fillStyle = fill;
  x.beginPath();
  x.arc(cx, cy, r, 0, 7);
  x.fill();
}

/** The lines of Poker Bank's pages: one set that lives on while pages change. */
export const lines = new Lines();
