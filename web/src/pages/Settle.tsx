import { useEffect, useState } from 'react';
import type { Game } from '../../../shared/types.ts';
import { api, errorText } from '../api.ts';
import { Info } from '../components/Info.tsx';
import { ErrorLine, Page } from '../components/Layout.tsx';
import { nth } from '../components/Rows.tsx';
import { eur, parseEur, signed, tone } from '../format.ts';
import { useT } from '../i18n.ts';
import { lines } from '../line/engine.ts';
import { At, Hero } from '../line/Hero.tsx';
import { seat } from '../line/math.ts';
import { Num } from '../line/Num.tsx';
import { ring } from '../line/shapes.ts';
import { go } from '../router.ts';
import { useApi } from '../useApi.ts';

export function Settle({ id }: { id: number }) {
  const t = useT();
  const game = useApi<Game>(`/games/${id}`);
  const [stacks, setStacks] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (game.data?.status === 'closed') go(`/game/${id}`, true);
  }, [game.data, id]);

  const g = game.data;
  const players = g?.players ?? [];
  const n = players.length;
  const rows = players.map((p) => {
    const raw = stacks[p.playerId] ?? '';
    return { p, raw, cents: parseEur(raw) };
  });
  const complete = n > 0 && rows.every((x) => x.cents !== null);
  const counted = rows.reduce((s, x) => s + (x.cents ?? 0), 0);
  const onTable = g?.totals.onTable ?? 0;
  const off = counted - onTable;
  const correct = complete && off !== 0 && Boolean(g?.allowChipCorrection);
  const status = off > 0 ? t.settle.tooMuch(eur(off)) : off < 0 ? (complete ? t.settle.missing(eur(-off)) : t.settle.left(eur(-off))) : t.settle.match;

  const close = async () => {
    setBusy(true);
    try {
      const closed = await api<Game>(`/games/${id}/close`, 'POST', { stacks: rows.map((x) => ({ playerId: x.p.playerId, stack: x.cents })), correct });
      game.setData(closed);
      go(`/game/${id}`, true);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  // One line per slice of the table's money: the ring fills up as the stacks are counted.
  const slice = Math.max(1, onTable / 8);

  return (
    <Page title={t.settle.title} back={`/game/${id}`} className="split with-footer"
      actions={<Info label={t.settle.aboutCheck}>{t.settle.infoCheck}</Info>}>
      <div className="stage">
        <Hero height={250} rest={[126, 80]} scene={g && ((w, s) => ({
          key: 'settle',
          lines: ring(w / 2, 126 * s, 80 * s, rows.map(({ p, cents }, i) => ({
            a: seat(i, n),
            h: 5.2 * s,
            lines: Math.min(8, (cents ?? 0) / slice),
            tint: cents === null ? 0 : Math.sign(cents - p.debt) * 0.9,
          })), 8),
          ring: [w / 2, 126 * s],
        }))}>
          {(w, s) => g && (
            <>
              <At x={w / 2} y={122 * s} a="c"><Num className="light" style={{ fontSize: 34 * s }} k="total" a="c" value={eur(counted)} /></At>
              <At x={w / 2} y={149 * s} a="c" className="muted s13">{t.settle.of(eur(onTable))}</At>
            </>
          )}
        </Hero>
      </div>

      <div className="flow">
        {g && (
          <ul className="rows stacks">
            {rows.map(({ p, raw, cents }, i) => (
              <li key={p.playerId} className="line gap" style={nth(i)}>
                <label className="grow min0" htmlFor={`stack-${p.playerId}`}>
                  <span className="ellipsis block">{p.name}</span>
                  <span className="muted s13">{t.common.debt} {eur(p.debt)}</span>
                </label>
                <input id={`stack-${p.playerId}`} className={`field stack-input ${raw && cents === null ? 'invalid' : ''}`} inputMode="decimal"
                  autoComplete="off" aria-label={t.settle.stackAria(p.name)} placeholder={t.game.stack} value={raw}
                  onChange={(e) => setStacks((s) => ({ ...s, [p.playerId]: e.target.value }))}
                  onBlur={() => cents && lines.kick(seat(i, n), 70)}
                  enterKeyHint={i < n - 1 ? 'next' : 'done'}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    const next = players[i + 1];
                    if (next) document.getElementById(`stack-${next.playerId}`)?.focus();
                    else e.currentTarget.blur();
                  }} />
                <span className={`big stack-result ${cents === null ? 'muted' : tone(cents - p.debt)}`}>{cents === null ? '–' : signed(cents - p.debt)}</span>
              </li>
            ))}
          </ul>
        )}
        <ErrorLine error={error ?? game.error} />
        <footer className="footer">
          <button className="btn solid grow" type="button" disabled={busy || !complete || (off !== 0 && !correct)} onClick={close}>
            {correct ? t.settle.correct(signed(-off)) : off === 0 && complete ? t.settle.close : status}
          </button>
        </footer>
      </div>
    </Page>
  );
}
