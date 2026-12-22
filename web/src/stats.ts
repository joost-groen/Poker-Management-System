import type { RecordKind, StatsGame, StatsOverview, StatsRecord } from '../../shared/types.ts';
import { longMonth, month, shortDay } from './format.ts';
import type { Period } from './period.ts';

// Everything the Stats pictures need, worked out once per answer from the server.

export interface Block {
  key: string;
  /** Short name for the axis and the full one for the title. */
  label: string;
  title: string;
  year: string;
  /** Positions in `games`, from 0. */
  games: number[];
  pot: number;
}

export interface Model {
  data: StatsOverview;
  blocks: Block[];
  /** Running total per player: index 0 is before the first game. */
  totals: Map<number, number[]>;
  names: Map<number, string>;
  /** Games each player was in, positions from 0. */
  played: Map<number, Set<number>>;
  ticks: { game: number; label: string }[];
}

const monthKey = (d: Date) => d.getFullYear() * 12 + d.getMonth();

/** Weeks inside one month; months; quarters after a year; years after two and a half. */
function blocks(games: StatsGame[], period: Period): Block[] {
  if (!games.length) return [];
  const dates = games.map((g) => new Date(g.startedAt));
  const now = new Date();
  const span = monthKey(dates[dates.length - 1]) - monthKey(dates[0]) + 1;
  const mode = period === 'month' ? 'week' : span > 30 ? 'year' : span > 12 ? 'quarter' : 'month';
  const key = {
    week: (d: Date) => Math.floor((d.getDate() - 1) / 7),
    month: monthKey,
    quarter: (d: Date) => Math.floor(monthKey(d) / 3),
    year: (d: Date) => d.getFullYear(),
  }[mode];
  const name = (k: number): [label: string, title: string, year: string] => {
    if (mode === 'week') {
      const from = new Date(now.getFullYear(), now.getMonth(), k * 7 + 1);
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      return [shortDay(from), `${shortDay(from)} – ${shortDay(new Date(now.getFullYear(), now.getMonth(), Math.min(end, k * 7 + 7)))}`, ''];
    }
    if (mode === 'year') return [String(k), String(k), ''];
    if (mode === 'quarter') return [`Q${(k % 4) + 1}`, `Q${(k % 4) + 1} ${Math.floor(k / 4)}`, String(Math.floor(k / 4))];
    const d = new Date(Math.floor(k / 12), k % 12, 1);
    return [month(d), longMonth(d, true), span > 6 ? String(d.getFullYear()) : ''];
  };
  const first = mode === 'week' ? 0 : key(dates[0]);
  const last = mode === 'week' ? Math.max(key(now), key(dates[dates.length - 1])) : key(dates[dates.length - 1]);
  const out = Array.from({ length: last - first + 1 }, (_, i): Block => {
    const [label, title, year] = name(first + i);
    return { key: `${mode}${first + i}`, label, title, year, games: [], pot: 0 };
  });
  games.forEach((g, i) => {
    const b = out[key(dates[i]) - first];
    b.games.push(i);
    b.pot += g.pot;
  });
  return out;
}

export function model(data: StatsOverview, period: Period): Model {
  const n = data.games.length;
  const totals = new Map<number, number[]>();
  const names = new Map<number, string>();
  const played = new Map<number, Set<number>>();
  for (const p of data.people) {
    const t = new Array<number>(n + 1).fill(0);
    for (const [g, cents] of p.results) t[g] += cents;
    for (const [g, cents] of p.corrections) t[g] += cents;
    for (let i = 1; i <= n; i++) t[i] += t[i - 1];
    totals.set(p.playerId, t);
    names.set(p.playerId, p.name);
    played.set(p.playerId, new Set(p.results.map(([g]) => g - 1)));
  }
  const dates = data.games.map((g) => new Date(g.startedAt));
  const long = n > 0 && monthKey(dates[n - 1]) - monthKey(dates[0]) > 11;
  const ticks = dates.flatMap((d, i) => {
    if (period === 'month' || n < 8) return [{ game: i + 1, label: shortDay(d) }];
    if (i && monthKey(d) === monthKey(dates[i - 1])) return [];
    return [{ game: i + 1, label: long ? `${month(d)} ${String(d.getFullYear()).slice(2)}` : month(d) }];
  });
  return { data, blocks: blocks(data.games, period), totals, names, played, ticks };
}

export interface Summary {
  games: number;
  won: number;
  avgPot: number;
  avgPlayers: number;
  avgMinutes: number | null;
}

export function summary(data: StatsOverview, block: Block | null): Summary {
  if (!block) return { games: data.games.length, won: data.won, avgPot: data.avgPot, avgPlayers: data.avgPlayers, avgMinutes: data.avgMinutes };
  const list = block.games.map((i) => data.games[i]);
  const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0);
  const minutes = list.flatMap((g) => (g.minutes === null ? [] : [g.minutes]));
  return {
    games: list.length,
    won: list.reduce((s, g) => s + g.won, 0),
    avgPot: Math.round(mean(list.map((g) => g.pot))),
    avgPlayers: Math.round(mean(list.map((g) => g.players)) * 10) / 10,
    avgMinutes: minutes.length ? Math.round(mean(minutes)) : null,
  };
}

const STREAKS: RecordKind[] = ['winStreak', 'lossStreak'];

/** The games (positions from 1) that make up a record held over several of them. */
export function recordGames(m: Model, r: StatsRecord): number[] {
  const mine = m.data.people.find((p) => p.playerId === r.playerId)?.results ?? [];
  if (STREAKS.includes(r.kind)) {
    const side = r.kind === 'winStreak' ? 1 : -1;
    let run: number[] = [];
    for (const [g, cents] of mine) {
      run = Math.sign(cents) === side ? [...run, g] : [];
      if (run.length === r.value) return run;
    }
    return run;
  }
  const best = new Map<number, number>();
  for (const p of m.data.people) for (const [g, cents] of p.results) best.set(g, Math.max(best.get(g) ?? 0, cents));
  return mine.filter(([g, cents]) => cents > 0 && cents === best.get(g)).map(([g]) => g);
}
