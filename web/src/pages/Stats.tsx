import { useMemo, useRef, useState } from 'react';
import type { RecordKind, StatsOverview, StatsRecord } from '../../../shared/types.ts';
import { prefetch } from '../api.ts';
import { Info } from '../components/Info.tsx';
import { Arrow } from '../components/Icons.tsx';
import { Choice, ErrorLine, Fact, Page } from '../components/Layout.tsx';
import { PeriodSwitch } from '../components/PeriodSwitch.tsx';
import { nth, useRows } from '../components/Rows.tsx';
import { Scrub } from '../components/Scrub.tsx';
import { day, eur, roundEur, shortDay, shortEur, signed } from '../format.ts';
import { useT, type Dict } from '../i18n.ts';
import { At, Hero } from '../line/Hero.tsx';
import { clamp, polar, seat, sparse } from '../line/math.ts';
import { Num } from '../line/Num.tsx';
import { outcome, presence, race, run, terrain, type Followed } from '../line/shapes.ts';
import { reducedMotion } from '../line/theme.ts';
import { depart, move } from '../line/travel.ts';
import { periodQuery, usePeriod } from '../period.ts';
import { model, recordGames, summary, type Model } from '../stats.ts';
import { useApi } from '../useApi.ts';

type Tab = 'overview' | 'race' | 'attendance' | 'records';

// What was open and chosen lasts as long as the visit: coming back from a player shows the same picture.
const memory: { tab: Tab; followed: Followed[] | null; only: boolean; present: number | null; record: RecordKind | null } =
  { tab: 'overview', followed: null, only: false, present: null, record: null };

export function Stats() {
  const t = useT();
  const period = usePeriod();
  const { data, error } = useApi<StatsOverview>(`/stats${periodQuery(period)}`);
  const m = useMemo(() => (data ? model(data, period) : null), [data, period]);
  const [tab, setTab] = useState(memory.tab);
  const open = (next: Tab) => move(() => setTab((memory.tab = next)));
  const View = { overview: Overview, race: Race, attendance: Attendance, records: Records }[tab];
  const ready = m && m.data.games.length > 0;

  return (
    <Page title={t.stats.title} className="split" actions={<PeriodSwitch />} below={
      <Choice className="tabs" label={t.stats.title} value={tab} onChange={open}
        options={[['overview', t.stats.overview], ['race', t.stats.race], ['attendance', t.stats.attendance], ['records', t.stats.records]]} />
    }>
      {ready ? <View key={`${tab}/${period}`} m={m} id={`${tab}/${period}`} /> : (
        <>
          <div className="stage">
            <Hero height={300} scene={null}>{(w, s) => data && <At x={w / 2} y={150 * s} a="c" className="muted">{t.stats.empty}</At>}</Hero>
          </div>
          <div className="flow" />
        </>
      )}
      <ErrorLine error={error} />
    </Page>
  );
}

interface ViewProps { m: Model; id: string }

/** Axis under the plateaus: names, and the year where it changes. */
function BlockNames({ m, x, y, selected = -1 }: { m: Model; x: (i: number) => number; y: number; selected?: number }) {
  return m.blocks.map((b, i) => (
    <div key={b.key}>
      <At x={x(i)} y={y + 21} a="c" className={`${m.blocks.length > 6 ? 's13' : 's14'} ${selected === i ? '' : 'muted'}`}>{b.label}</At>
      {b.year && b.year !== m.blocks[i - 1]?.year && <At x={x(i)} y={y + 39} a="c" className="s13 muted">{b.year}</At>}
    </div>
  ));
}

function Overview({ m, id }: ViewProps) {
  const t = useT();
  const { data, blocks } = m;
  const [selected, setSelected] = useState(-1);
  const block = blocks[selected] ?? null;
  const s = summary(data, block);
  const many = blocks.length > 6;
  const pots = blocks.map((b) => b.pot);
  const years = blocks.some((b) => b.year);
  return (
    <>
      <div className="stage">
        <Hero height={years ? 316 : 298} scene={(w, k) => ({ key: id, ...terrain(w, 260 * k, 146 * k, pots, selected) })}>
          {(w, k) => {
            const g = terrain(w, 260 * k, 146 * k, pots, selected);
            return (
              <>
                <At x={19} y={42 * k}><Num className="light s50" value={eur(block ? block.pot : data.volume)} /></At>
                <At x={w - 20} y={51 * k} a="r" className="muted s15">
                  {block ? block.title : <>{t.stats.volume}<Info label={t.stats.aboutVolume}>{t.stats.infoVolume}</Info></>}
                </At>
                <BlockNames m={m} x={g.x} y={260 * k} selected={selected} />
                {blocks.map((b, i) => (
                  <div key={b.key}>
                    <At x={g.x(i)} y={g.top[i] - 15} a="c" className={`${many ? 's13' : 's15'} ${block && block !== b ? 'muted' : ''}`}>{many ? shortEur(b.pot) : eur(b.pot)}</At>
                    <button type="button" className="over" aria-pressed={i === selected} aria-label={`${b.title} ${eur(b.pot)}`} onClick={() => setSelected(i === selected ? -1 : i)}
                      style={{ left: g.x(i) - g.width / 2, width: g.width, top: 84 * k, height: 210 * k }} />
                  </div>
                ))}
              </>
            );
          }}
        </Hero>
      </div>
      <div className="flow">
        <ul className="rows">
          <Fact label={t.common.games} value={s.games} />
          {s.games > 0 && (
            <>
              <Fact label={t.stats.won} value={eur(s.won)} info={<Info label={t.stats.aboutWon}>{t.stats.infoWon}</Info>} />
              <Fact label={t.stats.avgPot} value={roundEur(s.avgPot)} />
              <Fact label={t.stats.avgPlayers} value={s.avgPlayers.toLocaleString(t.locale)} />
              <Fact label={t.stats.avgLength} value={s.avgMinutes === null ? '–' : t.stats.duration(s.avgMinutes)} info={<Info label={t.stats.aboutLength}>{t.stats.infoLength}</Info>} />
            </>
          )}
          {!block && data.chipCorrections !== 0 && (
            <Fact label={t.stats.chipCorrections} value={signed(data.chipCorrections)} info={<Info label={t.stats.chipCorrections}>{t.stats.infoChipCorrections}</Info>} />
          )}
        </ul>
      </div>
    </>
  );
}

/** Leaders and the tail end: the first picture shows how far apart things are. */
const firstFollowed = (m: Model): Followed[] =>
  [...new Set([0, 1, 2, m.data.people.length - 1])].filter((i) => m.data.people[i]).map((i, colour) => ({ id: m.data.people[i].playerId, colour }));

function Race({ m, id }: ViewProps) {
  const t = useT();
  const { data, totals, names } = m;
  const games = data.games.length;
  const [followed, setFollowed] = useState(() => {
    const kept = memory.followed?.filter((f) => totals.has(f.id));
    return kept?.length ? kept : firstFollowed(m);
  });
  const [only, setOnly] = useState(memory.only);
  // Every visit plays once, at the same length for 5 games or 500.
  const seconds = reducedMotion.matches ? 0 : games < 8 ? 2.6 : 6;
  const [play, setPlay] = useState(seconds);
  const [at, setAt] = useState(seconds ? 0 : games);
  const shownAt = useRef(at);

  // The list keeps up with the lines, but only as often as rows can move without a blur.
  const ticking = useRef(0);
  const onStep = (g: number) => {
    const now = performance.now();
    if (g === shownAt.current || (g < games && now - ticking.current < 280)) return;
    ticking.current = now;
    shownAt.current = g;
    depart();
    setAt(g);
    if (g >= games) setPlay(0);
  };
  const jump = (g: number) => {
    setPlay(0);
    if (g === shownAt.current && !play) return;
    shownAt.current = g;
    depart();
    setAt(g);
  };

  const toggle = (player: number) => {
    let next = followed.filter((f) => f.id !== player);
    if (next.length === followed.length) {
      const free = [0, 1, 2, 3].find((c) => !next.some((f) => f.colour === c));
      const colour = free ?? next[0].colour;
      if (free === undefined) next = next.slice(1);
      next.push({ id: player, colour });
    } else if (!next.length) return;
    setFollowed((memory.followed = next));
  };

  const order = useMemo(() => {
    const final = new Map(data.people.map((p, i) => [p.playerId, i]));
    return [...totals.keys()].sort((a, b) => totals.get(b)![at] - totals.get(a)![at] || final.get(a)! - final.get(b)!);
  }, [totals, data, at]);
  const shown = useRows(order);
  const leader = only ? order.find((p) => followed.some((f) => f.id === p))! : order[0];
  const when = at ? day(data.games[at - 1].startedAt) : t.stats.start;
  const picture = (w: number, k: number) => race(w, 96 * k, 276 * k, totals, followed, only, at, play, id);

  return (
    <>
      <div className="stage">
        <Hero height={310} scene={(w, k) => {
          const g = picture(w, k);
          return { key: id, lines: g.lines, race: { ...g.race, onStep } };
        }}>
          {(w, k) => {
            const g = picture(w, k);
            const ticks = sparse(m.ticks.map((x) => ({ ...x, x: g.x(x.game) })), games > 100 ? 58 : 46);
            return (
              <>
                <At x={20} y={30 * k} className="light s30">{names.get(leader)}</At>
                <At x={20} y={61 * k} className="muted s15">{when}</At>
                <At x={w - 20} y={36 * k} a="r"><Num className="light s44" value={signed(totals.get(leader)![at])} /></At>
                {followed.filter((f) => totals.has(f.id)).map((f, i) => (
                  <At key={f.id} x={g.x1 + 13} y={g.ends[i]} className="s13 race-name"><i className={`mark c${f.colour}`} /><span className="ellipsis">{names.get(f.id)}</span></At>
                ))}
                {ticks.map((x) => <At key={x.game} x={x.x} y={296 * k} a="c" className="muted s12">{x.label}</At>)}
                <Scrub label={t.stats.race} value={at} max={games} text={`${when}, ${names.get(leader)} ${signed(totals.get(leader)![at])}`}
                  onMove={(x) => jump(Math.round(clamp((x - g.x0) / (g.x1 - g.x0)) * games))} onStep={jump}
                  style={{ left: 0, width: g.x1 + 14, top: 84 * k, height: 204 * k }} />
              </>
            );
          }}
        </Hero>
        <Choice label={t.stats.race} value={only ? 'chosen' : 'all'} onChange={(v) => setOnly((memory.only = v === 'chosen'))}
          options={[['all', t.stats.everyone], ['chosen', t.stats.chosen]]} />
      </div>
      <div className="flow">
        <ol className="rows race-list">
          {shown.map((p, i) => {
            const f = followed.find((x) => x.id === p);
            return (
              <li key={p}>
                <button type="button" className={`race-row ${f ? '' : 'mid'}`} aria-pressed={Boolean(f)} onClick={() => toggle(p)}>
                  <span className="muted s15">{i + 1}</span>
                  <span className="ellipsis" data-k={`race${p}`}>{f && <i className={`mark c${f.colour}`} />}{names.get(p)}</span>
                  <span className="big">{signed(totals.get(p)![at])}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </>
  );
}

function Attendance({ m, id }: ViewProps) {
  const t = useT();
  const { data, blocks, names, played } = m;
  const list = data.attendance;
  const [chosen, setChosen] = useState(memory.present);
  const me = list.find((a) => a.playerId === chosen) ?? list[0];
  const shown = useRows(list);
  const games = data.games.length;
  if (!me) return null;
  const mine = played.get(me.playerId) ?? new Set<number>();
  const all = blocks.map((b) => b.games.length);
  const theirs = blocks.map((b) => b.games.filter((g) => mine.has(g)).length);
  const many = blocks.length > 6;
  const years = blocks.some((b) => b.year);
  return (
    <>
      <div className="stage">
        <Hero height={years ? 316 : 298} scene={(w, k) => ({ key: id, ...presence(w, 260 * k, 138 * k, all, theirs) })}>
          {(w, k) => {
            const g = presence(w, 260 * k, 138 * k, all, theirs);
            return (
              <>
                <At x={20} y={30 * k} className="light s30"><a href={`#/player/${me.playerId}`} data-k={`n${me.playerId}`}>{me.name}</a></At>
                <At x={20} y={61 * k} className="muted s15">{t.stats.shareOf(Math.round((me.games / games) * 100), games)}</At>
                <At x={w - 20} y={36 * k} a="r"><Num className="light s44" value={String(me.games)} /></At>
                <BlockNames m={m} x={g.x} y={260 * k} />
                {blocks.map((b, i) => all[i] > 0 && (
                  <At key={b.key} x={g.x(i)} y={g.top[i] - 15} a="c" className={`${many ? 's12' : 's15'} ${theirs[i] ? '' : 'muted'}`}>{theirs[i]}/{all[i]}</At>
                ))}
              </>
            );
          }}
        </Hero>
      </div>
      <div className="flow">
        <ul className="rows">
          {shown.map((a, i) => {
            const on = a.playerId === me.playerId;
            return (
              <li key={a.playerId} style={nth(i)}>
                <button type="button" className={`attendance-row ${on ? 'on' : 'mid'}`} aria-pressed={on} onClick={() => setChosen((memory.present = a.playerId))}>
                  <span className="ellipsis">{names.get(a.playerId) ?? a.name}</span>
                  <span className="meter" aria-hidden="true"><i style={{ width: `${(a.games / list[0].games) * 100}%` }} /></span>
                  <span className="big">{a.games}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}

function recordValue(r: StatsRecord, t: Dict): string {
  switch (r.kind) {
    case 'biggestWin':
    case 'biggestLoss':
      return signed(r.value);
    case 'biggestPot':
      return eur(r.value);
    case 'longestGame':
      return t.stats.duration(r.value);
    default:
      return String(r.value);
  }
}

function Records({ m, id }: ViewProps) {
  const t = useT();
  const { records } = m.data;
  const [kind, setKind] = useState(memory.record);
  const r = records.find((x) => x.kind === kind) ?? records[0];
  if (!r) return null;
  const link = r.gameId ? `/game/${r.gameId}` : `/player/${r.playerId}`;
  const open = () => prefetch(r.gameId ? `/games/${r.gameId}` : `/players/${r.playerId}`);
  return (
    <>
      <div className="stage">
        {r.gameId ? <GameRecord m={m} r={r} id={id} /> : <RunRecord m={m} r={r} id={id} />}
      </div>
      <div className="flow">
        <ul className="rows">
          {records.map((x, i) => {
            const on = x === r;
            return (
              <li key={x.kind} style={nth(i)} className="record">
                <button type="button" className={`record-row ${on ? '' : 'muted'}`} aria-pressed={on} onClick={() => setKind((memory.record = x.kind))}>
                  <span className="ellipsis">{t.stats.record[x.kind]}</span>
                  <span className="ellipsis">{x.name ?? shortDay(x.startedAt!)}</span>
                  <span className="big ink">{recordValue(x, t)}</span>
                </button>
                <a className={`icon-btn end ${on ? '' : 'gone'}`} href={`#${link}`} tabIndex={on ? 0 : -1} aria-hidden={!on} onPointerDown={open}
                  aria-label={x.gameId ? t.stats.openGame : x.name}><Arrow size={18} /></a>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}

/** A record set in one game: that table, with its holder marked. */
function GameRecord({ m, r, id }: ViewProps & { r: StatsRecord }) {
  const t = useT();
  const position = m.data.games.findIndex((g) => g.gameId === r.gameId) + 1;
  const seats = m.data.people
    .flatMap((p) => p.results.filter(([g]) => g === position).map(([, cents]) => ({ id: p.playerId, name: p.name, cents })))
    .sort((a, b) => a.name.localeCompare(b.name));
  const holder = seats.findIndex((p) => p.id === r.playerId);
  const value = recordValue(r, t);
  const picture = (w: number, k: number) => outcome(w, 152 * k, 80 * k, seats.map((p) => p.cents), { out: 38 * k, dip: 25 * k, only: holder < 0 ? undefined : holder });
  return (
    <Hero height={298} scene={(w, k) => ({ key: `${id}/${r.kind}`, ...picture(w, k) })}>
      {(w, k) => {
        const g = picture(w, k);
        return (
          <>
            <At x={w / 2} y={147 * k} a="c"><Num className="light" style={{ fontSize: (value.length > 6 ? 28 : 34) * k }} value={value} /></At>
            <At x={w / 2} y={174 * k} a="c" className="muted s13">{t.stats.record[r.kind]}</At>
            {seats.length <= 12 && seats.map((p, i) => {
              const [, y] = g.outside(i, 19);
              const [dx] = polar(1, seat(i, seats.length));
              const [x] = g.outside(i, 19 + Math.abs(dx) * 16);
              return <At key={p.id} x={clamp(x, 34, w - 34)} y={y} a="c" className={`s13 ${i === holder ? '' : 'muted'}`}>{p.name.length > 8 ? `${p.name.slice(0, 7)}…` : p.name}</At>;
            })}
          </>
        );
      }}
    </Hero>
  );
}

/** A record held over many games: the holder's balance, with those games marked. */
function RunRecord({ m, r, id }: ViewProps & { r: StatsRecord }) {
  const t = useT();
  const totals = m.totals.get(r.playerId!) ?? [0, 0];
  const games = useMemo(() => recordGames(m, r), [m, r]);
  const streak = r.kind !== 'mostWins';
  return (
    <Hero height={298} scene={(w, k) => ({ key: `${id}/${r.kind}`, ...run(w, 106 * k, 160 * k, totals, games.length ? games : [1], streak, r.kind === 'lossStreak') })}>
      {(w, k) => (
        <>
          <At x={19} y={42 * k}><Num className="light s50" value={String(r.value)} /></At>
          <At x={w - 20} y={42 * k} a="r" className="muted s15">{t.stats.record[r.kind]}</At>
          <At x={w - 20} y={64 * k} a="r" className="s15">{r.name}</At>
        </>
      )}
    </Hero>
  );
}
