import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { Game, Player } from '../../../shared/types.ts';
import { api, errorText } from '../api.ts';
import { Info } from '../components/Info.tsx';
import { Plus } from '../components/Icons.tsx';
import { Choice, ErrorLine, Page, Switch } from '../components/Layout.tsx';
import { nth } from '../components/Rows.tsx';
import { eur, parseEur } from '../format.ts';
import { useT } from '../i18n.ts';
import { lines } from '../line/engine.ts';
import { At, Hero } from '../line/Hero.tsx';
import { seat } from '../line/math.ts';
import { Num } from '../line/Num.tsx';
import { ring } from '../line/shapes.ts';
import { go } from '../router.ts';
import { useApi } from '../useApi.ts';

const PRESETS = [500, 1000, 2000, 5000];
const OTHER = 0;
const LAST_KEY = 'poker-bank-last-setup';

function loadLast(): { buyIn: number; players: number[]; correction?: boolean } {
  try {
    return JSON.parse(localStorage.getItem(LAST_KEY) ?? '') ?? { buyIn: 2000, players: [] };
  } catch {
    return { buyIn: 2000, players: [] };
  }
}

export function NewGame() {
  const t = useT();
  const [last] = useState(loadLast);
  const players = useApi<Player[]>('/players');
  const [preset, setPreset] = useState(PRESETS.includes(last.buyIn) ? last.buyIn : OTHER);
  const [other, setOther] = useState(PRESETS.includes(last.buyIn) ? '' : String(last.buyIn / 100));
  const [allowProfitCashouts, setAllowProfitCashouts] = useState(false);
  const [allowChipCorrection, setAllowChipCorrection] = useState(last.correction ?? false);
  // In the order they were picked: that is their seat on the ring while setting up.
  const [selected, setSelected] = useState<number[]>(last.players);
  const [newName, setNewName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Drop remembered players that no longer exist.
  useEffect(() => {
    if (players.data) setSelected((s) => s.filter((id) => players.data!.some((p) => p.id === id)));
  }, [players.data]);

  // Regulars first; new players come last, by name.
  const list = useMemo(() => [...(players.data ?? [])].sort((a, b) => (b.played ?? 0) - (a.played ?? 0) || a.name.localeCompare(b.name)), [players.data]);
  const buyIn = preset || parseEur(other) || 0;
  const n = selected.length;

  const toggle = (id: number) => {
    const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
    setSelected(next);
    if (next.length > n) requestAnimationFrame(() => lines.kick(seat(next.length - 1, next.length), 120));
  };

  const addPlayer = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    try {
      const p = await api<Player>('/players', 'POST', { name: newName });
      players.setData((old) => [...(old ?? []), p]);
      setSelected((s) => [...s, p.id]);
      setNewName('');
      setError(null);
    } catch (err) {
      setError(errorText(err));
    }
  };

  const start = async () => {
    setBusy(true);
    try {
      const g = await api<Game>('/games', 'POST', { buyIn, playerIds: selected, allowProfitCashouts, allowChipCorrection });
      try {
        localStorage.setItem(LAST_KEY, JSON.stringify({ buyIn, players: selected, correction: allowChipCorrection }));
      } catch {
        /* convenience only */
      }
      go(`/game/${g.id}`, true);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <Page title={t.newGame.title} back="/" className="split with-footer">
      <div className="stage">
        <Hero height={222} rest={[112, 82]} scene={players.data && ((w, s) => ({
          key: 'new',
          lines: ring(w / 2, 112 * s, 82 * s, selected.map((_, i) => ({ a: seat(i, n), h: 4.6 * s, lines: 3 })), 5),
          ring: [w / 2, 112 * s],
        }))}>
          {(w, s) => players.data && (
            <>
              <At x={w / 2} y={108 * s} a="c"><Num className="light" style={{ fontSize: 36 * s }} k="total" a="c" value={eur(n * buyIn)} /></At>
              <At x={w / 2} y={136 * s} a="c" className="muted s13">{t.stats.playersN(n)}</At>
            </>
          )}
        </Hero>
      </div>

      <div className="flow">
        <div className="line">
          <span className="grow muted fact-label">
            {t.common.buyIn}
            <Info label={t.newGame.infoBuyInLabel}>{t.newGame.infoBuyIn}</Info>
          </span>
          <Choice label={t.common.buyIn} value={preset} onChange={setPreset}
            options={[...PRESETS.map((p): [number, string] => [p, eur(p)]), [OTHER, t.newGame.other]]} />
        </div>
        {preset === OTHER && (
          <input className={`field ${other && !parseEur(other) ? 'invalid' : ''}`} inputMode="decimal" autoFocus={!other}
            placeholder={t.newGame.otherAmount} aria-label={t.newGame.otherAmountLabel}
            value={other} onChange={(e) => setOther(e.target.value)} />
        )}
        <Switch label={t.newGame.allowProfitCashouts} checked={allowProfitCashouts} onChange={setAllowProfitCashouts}
          info={<Info label={t.newGame.allowProfitCashouts}>{t.newGame.infoProfitCashouts}</Info>} />
        <Switch label={t.newGame.allowChipCorrection} checked={allowChipCorrection} onChange={setAllowChipCorrection}
          info={<Info label={t.newGame.allowChipCorrection}>{t.newGame.infoChipCorrection}</Info>} />

        <h2 className="cap">{t.common.players}</h2>
        <ul className="picks rows">
          {list.map((p, i) => (
            <li key={p.id} style={nth(i >> 1)}>
              <button type="button" className="pick" aria-pressed={selected.includes(p.id)} onClick={() => toggle(p.id)}>
                <span className="ellipsis">{p.name}</span>
              </button>
            </li>
          ))}
        </ul>
        <form className="line gap" onSubmit={addPlayer}>
          <input className="field grow" placeholder={t.newGame.addPlayer} aria-label={t.newGame.newPlayerName}
            maxLength={40} value={newName} onChange={(e) => setNewName(e.target.value)} />
          <button className="round" type="submit" aria-label={t.newGame.addPlayer} disabled={!newName.trim()}><Plus /></button>
        </form>
        <ErrorLine error={error ?? players.error} />

        <footer className="footer">
          <button className="btn solid grow" type="button" disabled={busy || n < 2 || !buyIn} onClick={start}>
            {t.newGame.start(n, eur(buyIn))}
          </button>
        </footer>
      </div>
    </Page>
  );
}
