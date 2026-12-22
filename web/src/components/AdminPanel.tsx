import { useEffect, useState } from 'react';
import type { Game, LogEvent } from '../../../shared/types.ts';
import { api, errorText } from '../api.ts';
import { time } from '../format.ts';
import { useT } from '../i18n.ts';
import type { Act } from '../pages/Game.tsx';
import { go } from '../router.ts';
import { Trash } from './Icons.tsx';
import { Info } from './Info.tsx';
import { ErrorLine, Switch } from './Layout.tsx';

/** Admin-only tools for one game: date, correction flags, full log, removing players, reopen and delete. */
export function AdminPanel({ g, busy, act }: { g: Game; busy: boolean; act: Act }) {
  const t = useT();
  const live = g.status === 'live';
  const [date, setDate] = useState(g.startedAt.slice(0, 10));
  const [log, setLog] = useState<LogEvent[] | null>(null);
  const [remove, setRemove] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reload the log whenever the game changes (own actions, other phones via polling).
  const signature = g.players.map((p) => `${p.playerId}:${p.buyins}:${p.cashouts}`).join(',');
  useEffect(() => {
    if (!live) return;
    api<LogEvent[]>(`/games/${g.id}/log`).then(setLog, (e) => setError(errorText(e)));
  }, [g.id, live, signature]);

  const kind = (e: LogEvent, index: number) => {
    if (e.type === 'cashout') return t.admin.cashout;
    if (e.initial) return t.admin.opening;
    // A buy-in that is a player's first entry in the game is a late join.
    return log!.slice(0, index).some((x) => x.playerId === e.playerId) ? t.admin.rebuy : t.admin.joined;
  };

  const deleteGame = async () => {
    try {
      await api(`/games/${g.id}`, 'DELETE');
      go('/', true);
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <section className="admin">
      <h2 className="cap">{t.admin.title}</h2>

      <Switch label={t.game.correctionGame} checked={g.correctionGame} disabled={busy}
        onChange={(on) => act('', 'PATCH', { correctionGame: on })}
        info={<Info label={t.game.correctionGame}>{t.admin.infoCorrectionGame}</Info>} />
      {live && (
        <Switch label={t.newGame.allowChipCorrection} checked={g.allowChipCorrection} disabled={busy}
          onChange={(on) => act('', 'PATCH', { allowChipCorrection: on })}
          info={<Info label={t.newGame.allowChipCorrection}>{t.newGame.infoChipCorrection}</Info>} />
      )}

      <div className="line gap">
        <input className="field grow" type="date" aria-label={t.admin.date} value={date} onChange={(e) => setDate(e.target.value)} />
        <button className="btn small" type="button" disabled={busy || !date || date === g.startedAt.slice(0, 10)}
          onClick={() => act('', 'PATCH', { date })}>{t.admin.saveDate}</button>
      </div>

      {live && g.players.length > 0 && (
        <div className="line gap">
          <select className="field grow" aria-label={t.admin.removePlayerAria} value={remove} onChange={(e) => setRemove(e.target.value)}>
            <option value="">{t.admin.removePlayer}</option>
            {g.players.map((p) => <option key={p.playerId} value={p.playerId}>{p.name}</option>)}
          </select>
          <button className="btn small" type="button" disabled={busy || !remove}
            onClick={() => act(`/players/${remove}`, 'DELETE').then(() => setRemove(''))}>{t.admin.remove}</button>
        </div>
      )}

      {live && log && (
        <>
          <h3 className="cap">{t.admin.log}<Info label={t.admin.aboutLog}>{t.admin.infoLog}</Info></h3>
          <ul>
            {log.map((e, i) => (
              <li key={e.id} className="line gap">
                <span className="muted">{time(e.createdAt)}</span>
                <span className="grow ellipsis">{e.name}</span>
                <span className="muted">{kind(e, i)}</span>
                <button className="icon-btn end" type="button" disabled={busy} aria-label={t.admin.deleteEntry(kind(e, i), e.name)}
                  onClick={() => act(`/log/${e.id}`, 'DELETE')}><Trash /></button>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="line gap actions">
        {!live && <button className="btn grow" type="button" disabled={busy} onClick={() => act('/reopen')}>{t.admin.reopen}</button>}
        {confirmDelete
          ? <button className="btn danger grow" type="button" onClick={deleteGame}>{t.common.deleteForGood}</button>
          : <button className="btn grow" type="button" onClick={() => setConfirmDelete(true)}>{t.admin.deleteGame}</button>}
        <Info label={t.admin.aboutReopen}>{t.admin.infoReopen}</Info>
      </div>
      <ErrorLine error={error} />
    </section>
  );
}
