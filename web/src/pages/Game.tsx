import { useEffect, useRef, useState } from 'react';
import type { Game as GameT, Player } from '../../../shared/types.ts';
import { api, errorText, useAdmin } from '../api.ts';
import { AdminPanel } from '../components/AdminPanel.tsx';
import { Info } from '../components/Info.tsx';
import { Arrow, Plus, Screen, Undo } from '../components/Icons.tsx';
import { ErrorLine, Fact, Page } from '../components/Layout.tsx';
import { nth } from '../components/Rows.tsx';
import { day, eur, signed, tone } from '../format.ts';
import { useT } from '../i18n.ts';
import { lines } from '../line/engine.ts';
import { At, Hero } from '../line/Hero.tsx';
import { polar, seat } from '../line/math.ts';
import { Num } from '../line/Num.tsx';
import { chord, outcome, table } from '../line/shapes.ts';
import { backTo } from '../router.ts';
import { useApi } from '../useApi.ts';

/** More players than this and their names no longer fit on the ring: they are listed below it. */
export const SEATS = 12;

export type Act = (path: string, method?: string, body?: unknown) => Promise<void>;
interface ViewProps {
  g: GameT;
  busy: boolean;
  act: Act;
  error: string | null;
}

export function Game({ id }: { id: number }) {
  const t = useT();
  const game = useApi<GameT>(`/games/${id}`, 4000);
  const [busy, setBusy] = useState(false);

  const act: Act = async (path, method = 'POST', body) => {
    setBusy(true);
    try {
      game.setData(await api<GameT>(`/games/${id}${path}`, method, body));
      game.setError(null);
    } catch (e) {
      game.setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const g = game.data;
  if (!g) {
    return (
      <Page title={t.game.fallbackTitle} back="/" className="split">
        <div className="stage"><Hero height={350} rest={[186, 84]} scene={null} /></div>
        <div className="flow"><ErrorLine error={game.error} /></div>
      </Page>
    );
  }
  const View = g.status === 'live' ? LiveGame : ClosedGame;
  return <View g={g} busy={busy} act={act} error={game.error} />;
}

export const short = (name: string, max: number) => (name.length > max ? `${name.slice(0, max - 1)}…` : name);

/** The ring answers what happened since the last render, also when it happened on another phone. */
export function useEcho(g: GameT | null) {
  const before = useRef(g);
  useEffect(() => {
    const old = before.current;
    before.current = g;
    if (!old || !g || old === g || old.id !== g.id) return;
    g.players.forEach((p, i) => {
      const was = old.players.find((x) => x.playerId === p.playerId);
      const angle = seat(i, g.players.length);
      if (p.buyins > (was?.buyins ?? 0)) lines.wave(angle, 95);
      else if (was && p.cashouts > was.cashouts) lines.kick(angle, -160);
    });
  }, [g]);
}

function LiveGame({ g, busy, act, error }: ViewProps) {
  const t = useT();
  const admin = useAdmin();
  const [picked, setPicked] = useState<number | null>(null);
  useEcho(g);

  const n = g.players.length;
  const index = Math.max(0, g.players.findIndex((p) => p.playerId === (picked ?? g.lastEvent?.playerId)));
  const p = g.players[index];
  const last = g.lastEvent;
  const pick = (i: number) => {
    setPicked(g.players[i].playerId);
    lines.kick(seat(i, n), 190, true);
  };
  const step = (path: string) => {
    setPicked(p.playerId);
    act(path, 'POST', { playerId: p.playerId });
  };

  return (
    <Page title={<h1><span data-k="when">{day(g.startedAt)}</span></h1>} back="/" className="split" actions={
      <>
        <a className="icon-btn" href={`#/tv/${g.id}`} aria-label={t.nav.tv}><Screen /></a>
        <a className="text-btn" href={`#/game/${g.id}/settle`}>{t.game.endGame}</a>
      </>
    }>
      <div className="stage">
        <Hero height={424} rest={[238, 138]} scene={(w, s) => ({
          key: `live${g.id}`,
          ...table(w, 238 * s, 138 * s, 44 * s, g.players.map((q) => q.debt), g.buyIn, index),
        })}>
          {(w, s) => {
            const { dents } = table(w, 0, 138 * s, 44 * s, g.players.map((q) => q.debt), g.buyIn);
            const dense = n > 9;
            return (
              <>
                <At x={w / 2} y={234 * s} a="c"><Num className="light" style={{ fontSize: (n > 7 ? 40 : 44) * s }} k="total" a="c" value={eur(g.totals.onTable)} /></At>
                <At x={w / 2} y={265 * s} a="c" className="muted s13">{t.common.onTable}</At>
                {n <= SEATS && g.players.map((q, i) => {
                  const [x, y] = polar((138 - (n > 7 ? 33 : 36)) * s - dents[i], seat(i, n));
                  const on = i === index;
                  return (
                    <button key={q.playerId} type="button" className={`seat ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => pick(i)}
                      style={{ transform: `translate(${w / 2 + x}px, ${238 * s + y}px) translate(-50%, -50%)`, fontSize: dense ? 15 : n > 7 ? 17 : 18 }}>
                      <span className="seat-name">{short(q.name, dense ? 7 : 8)}</span>
                      <span className={q.debt < 0 ? 'win' : ''}>{eur(q.debt)}</span>
                    </button>
                  );
                })}
              </>
            );
          }}
        </Hero>

        {p && (
          <div className="player-panel">
            <div className="line">
              <span className="grow min0">
                <a className="light s30 ellipsis block" href={`#/player/${p.playerId}`} data-k={`n${p.playerId}`}>{p.name}</a>
                <span className="muted s15 fact-label">
                  {t.common.buyins(p.buyins)}{p.cashouts > 0 && `, ${t.game.cashouts(p.cashouts)}`}
                  <Info label={t.game.aboutDebt}>{g.allowProfitCashouts ? t.newGame.infoProfitCashouts : t.game.infoDebt(eur(0))}</Info>
                </span>
              </span>
              <Num className={`light s46 ${p.debt < 0 ? 'win' : ''}`} value={eur(p.debt)} />
            </div>
            <div className="line gap actions">
              <button className="btn icon" type="button" disabled={busy || !last} onClick={() => act('/undo')}
                aria-label={last ? t.game.undoAria(last.name, last.type === 'buyin') : t.game.nothingToUndo}><Undo /></button>
              <button className="btn grow" type="button" onClick={() => step('/cashout')} aria-label={t.game.cashoutAria(p.name)}
                disabled={busy || (g.allowProfitCashouts ? g.totals.onTable : p.debt) < g.buyIn}>{t.game.cashout(eur(g.buyIn))}</button>
              <button className="btn solid grow" type="button" disabled={busy} onClick={() => step('/rebuy')}
                aria-label={t.game.rebuyAria(p.name)}>{t.game.rebuy(eur(g.buyIn))}</button>
            </div>
          </div>
        )}
      </div>

      <div className="flow">
        <ErrorLine error={error} />
        {n > SEATS && (
          <ul className="picks rows">
            {g.players.map((q, i) => (
              <li key={q.playerId}>
                <button type="button" className="pick" aria-pressed={i === index} onClick={() => pick(i)}>
                  <span className="grow ellipsis">{q.name}</span><span className={q.debt < 0 ? 'win' : ''}>{eur(q.debt)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <ul className="rows">
          {last && <Fact label={t.game.lastAction} value={<>{last.name} {last.type === 'buyin' ? '+' : '−'}{eur(g.buyIn)}</>} />}
          <Fact label={t.game.boughtIn} value={eur(g.totals.in)} />
          <Fact label={t.game.cashedOut} value={eur(g.totals.out)} />
          <Fact label={t.common.buyIn} value={eur(g.buyIn)} info={<Info label={t.game.aboutActions}>{t.game.infoActions(eur(g.buyIn), g.allowProfitCashouts)}</Info>} />
        </ul>
        <LateJoin g={g} busy={busy} act={act} />
        {admin && <AdminPanel g={g} busy={busy} act={act} />}
      </div>
    </Page>
  );
}

function LateJoin({ g, busy, act }: Omit<ViewProps, 'error'>) {
  const t = useT();
  const players = useApi<Player[]>('/players');
  const [pick, setPick] = useState('');
  const available = players.data?.filter((p) => !g.players.some((x) => x.playerId === p.id)) ?? [];
  if (available.length === 0) return null;
  return (
    <div className="line gap">
      <select className="field grow" aria-label={t.game.lateJoinAria} value={pick} onChange={(e) => setPick(e.target.value)}>
        <option value="">{t.game.lateJoin}</option>
        {available.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <Info label={t.game.aboutLateJoin}>{t.game.infoLateJoin}</Info>
      <button className="round" type="button" aria-label={t.game.addToGame} disabled={busy || !pick}
        onClick={() => act('/join', 'POST', { playerId: Number(pick) }).then(() => setPick(''))}><Plus /></button>
    </div>
  );
}

function ClosedGame({ g, busy, act, error }: ViewProps) {
  const t = useT();
  const admin = useAdmin();
  const n = g.players.length;
  const results = g.players.map((p) => p.result ?? 0);
  const at = (id: number) => g.players.findIndex((p) => p.playerId === id);
  const name = (id: number, fallback: string) => (id === 0 ? t.common.correction : fallback);

  return (
    <Page title={<h1><span data-k={`gd${g.id}`}>{day(g.startedAt)}</span></h1>} back={backTo('/', /^\/player\//, /^\/stats/)} className="split"
      actions={<span className="muted s15">{g.correctionGame ? t.game.correctionGame : t.game.buyInOf(eur(g.buyIn))}</span>}>
      <div className="stage">
        <Hero height={n > SEATS ? 330 : 356} rest={[186, 84]} scene={(w, s) => {
          const o = outcome(w, 186 * s, (n > SEATS ? 104 : 84) * s, results, { out: 30 * s, dip: 27 * s });
          return {
            key: `closed${g.id}`,
            ...o,
            chords: g.transfers.filter((x) => x.from && x.to)
              .map((x) => chord(`${x.from}-${x.to}-${x.amount}`, o.touch, at(x.from), at(x.to), n)),
          };
        }}>
          {(w, s) => {
            if (n > SEATS) return null;
            const o = outcome(w, 186 * s, 84 * s, results, { out: 30 * s, dip: 27 * s });
            return g.players.map((p, i) => {
              const [x, y] = o.outside(i, 31);
              return (
                <At key={p.playerId} x={Math.min(w - 38, Math.max(38, w / 2 + (x - w / 2) * 1.05))} y={y} a="c" className="seat-out">
                  <a href={`#/player/${p.playerId}`}>
                    <span className="seat-name">{short(p.name, 8)}</span>
                    <span>{signed(p.result ?? 0)}</span>
                  </a>
                </At>
              );
            });
          }}
        </Hero>
      </div>

      <div className="flow">
        <ErrorLine error={error} />
        <section>
          <h2 className="cap">{t.game.transfers}<Info label={t.game.aboutTransfers}>{t.game.infoTransfers}</Info></h2>
          {g.transfers.length === 0 ? <p className="muted">{t.game.nobodyOwes}</p> : (
            <ul className="rows">
              {g.transfers.map((tr, i) => (
                <li key={i} className="line transfer" style={nth(i)}>
                  <span className="ellipsis">{name(tr.from, tr.fromName)}</span>
                  <span className="muted"><Arrow /></span>
                  <span className="grow ellipsis">{name(tr.to, tr.toName)}</span>
                  <span className="big">{eur(tr.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <table className="sheet">
            <thead>
              <tr>
                <th>{t.common.players}</th>
                <th>{t.common.debt}</th>
                <th>{t.game.stack}</th>
                <th>{t.common.result}</th>
              </tr>
            </thead>
            <tbody>
              {g.players.map((p) => (
                <tr key={p.playerId}>
                  <td><a href={`#/player/${p.playerId}`}>{p.name}</a></td>
                  <td>{eur(p.debt)}</td>
                  <td>{eur(p.finalStack ?? 0)}</td>
                  <td className={tone(p.result ?? 0)}>{signed(p.result ?? 0)}</td>
                </tr>
              ))}
              {g.correction !== 0 && (
                <tr><td>{t.common.correction}</td><td /><td /><td className={tone(g.correction)}>{signed(g.correction)}</td></tr>
              )}
            </tbody>
          </table>
        </section>

        <ul className="rows">
          <Fact label={t.game.length} value={g.minutes === null ? '–' : t.stats.duration(g.minutes)} info={<Info label={t.stats.aboutLength}>{t.game.infoLength}</Info>} />
          <Fact label={t.stats.volume} value={eur(g.totals.in)} info={<Info label={t.stats.aboutVolume}>{t.game.infoVolume}</Info>} />
          <Fact label={t.stats.won} value={eur(results.reduce((s, r) => s + Math.max(r, 0), 0))} info={<Info label={t.stats.aboutWon}>{t.game.infoWon}</Info>} />
        </ul>

        {admin && <AdminPanel g={g} busy={busy} act={act} />}
      </div>
    </Page>
  );
}
