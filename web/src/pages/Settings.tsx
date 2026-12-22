import { useState, type FormEvent } from 'react';
import type { Meta, Player, Settings as GroupSettings } from '../../../shared/types.ts';
import { api, errorText, isNative, lockAdmin, onlineAdminName, showConnect, unlockAdmin, useAdmin } from '../api.ts';
import { BackupButton } from '../components/BackupButton.tsx';
import { Info } from '../components/Info.tsx';
import { Pencil, Restore, Trash } from '../components/Icons.tsx';
import { Choice, ErrorLine, Page } from '../components/Layout.tsx';
import { setLang, useLang, useT, type Lang } from '../i18n.ts';
import { useApi } from '../useApi.ts';

const LANGS: [Lang, string][] = [['en', 'English'], ['de', 'Deutsch']];

export function Settings() {
  const t = useT();
  const lang = useLang();
  const admin = useAdmin();
  const meta = useApi<Meta>('/meta');
  const via = onlineAdminName();

  return (
    <Page title={t.settings.title} className="single">
      <div className="line">
        <span className="grow muted">{t.settings.language}</span>
        <Choice label={t.settings.language} value={lang} options={LANGS} onChange={setLang} />
      </div>

      {(isNative || meta.data?.auth) && (
        <div className="line">
          <span className="grow muted">{t.settings.connection}</span>
          <button className="text-btn" type="button" onClick={showConnect}>{t.settings.changeConnection}</button>
        </div>
      )}

      <section>
        <div className="line gap">
          <h2 className="grow muted fact-label">{t.settings.admin}<Info label={t.settings.aboutAdmin}>{t.settings.infoAdmin}</Info></h2>
          {admin && <span>{via ?? t.settings.adminOn}</span>}
          {admin && !via && <button className="text-btn" type="button" onClick={lockAdmin}>{t.settings.lock}</button>}
          {!admin && meta.data && !meta.data.admin && <span>{t.settings.adminOff}</span>}
        </div>
        {!admin && meta.data?.admin && <Unlock />}
        {admin && <CorrectionAccount />}
        {admin && <BackupButton className="btn" />}
      </section>
      {admin && <ManagePlayers />}

      <ErrorLine error={meta.error} />
    </Page>
  );
}

/** The account that took the difference in games before chip corrections existed. */
function CorrectionAccount() {
  const t = useT();
  const settings = useApi<GroupSettings>('/settings');
  const players = useApi<Player[]>('/players?all=1');
  const [error, setError] = useState<string | null>(null);
  const change = async (value: string) => {
    try {
      settings.setData(await api<GroupSettings>('/settings', 'PATCH', { correctionPlayerId: value ? Number(value) : null }));
      setError(null);
    } catch (err) {
      setError(errorText(err));
    }
  };
  return (
    <>
      <div className="line gap">
        <label className="grow fact-label" htmlFor="correction-account">
          {t.settings.correctionAccount}
          <Info label={t.settings.correctionAccount}>{t.settings.infoCorrectionAccount}</Info>
        </label>
        <select id="correction-account" className="field" value={settings.data?.correctionPlayerId ?? ''} disabled={!settings.data || !players.data} onChange={(e) => change(e.target.value)}>
          <option value="">{t.settings.noAccount}</option>
          {players.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      <ErrorLine error={error ?? settings.error} />
    </>
  );
}

function Unlock() {
  const t = useT();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await unlockAdmin(pin);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <div className="line gap">
        <input className="field grow" type="password" autoComplete="off" aria-label={t.settings.adminPin}
          placeholder={t.settings.adminPin} value={pin} onChange={(e) => setPin(e.target.value)} />
        <button className="btn small" type="submit" disabled={busy || !pin}>{t.settings.unlock}</button>
      </div>
      <ErrorLine error={error} />
    </form>
  );
}

function ManagePlayers() {
  const t = useT();
  const players = useApi<Player[]>('/players?all=1');
  const [editing, setEditing] = useState<{ id: number; name: string } | null>(null);
  const [confirm, setConfirm] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<string | null>) => {
    try {
      setNote(await fn());
      setError(null);
      setConfirm(null);
      await players.reload();
    } catch (err) {
      setError(errorText(err));
    }
  };

  const rename = (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    run(async () => {
      await api(`/players/${editing.id}`, 'PATCH', { name: editing.name });
      setEditing(null);
      return null;
    });
  };

  const remove = (p: Player) =>
    run(async () => {
      const res = await api<{ archived: boolean }>(`/players/${p.id}`, 'DELETE');
      return res.archived ? t.settings.wasArchived(p.name) : t.settings.wasDeleted(p.name);
    });

  const restore = (p: Player) => run(async () => (await api(`/players/${p.id}/restore`, 'POST'), null));

  const active = players.data?.filter((p) => !p.archived) ?? [];
  const archived = players.data?.filter((p) => p.archived) ?? [];

  const row = (p: Player) =>
    editing?.id === p.id ? (
      <li key={p.id}>
        <form className="line gap" onSubmit={rename}>
          <input className="field grow" aria-label={t.player.name} maxLength={40} autoFocus value={editing.name}
            onChange={(e) => setEditing({ id: p.id, name: e.target.value })} />
          <button className="text-btn" type="submit" disabled={!editing.name.trim()}>{t.common.save}</button>
          <button className="text-btn muted" type="button" onClick={() => setEditing(null)}>{t.common.cancel}</button>
        </form>
      </li>
    ) : (
      <li key={p.id} className="line">
        <a className="grow ellipsis" href={`#/player/${p.id}`}>{p.name}</a>
        <button className="icon-btn" type="button" aria-label={t.settings.renameAria(p.name)} onClick={() => setEditing({ id: p.id, name: p.name })}>
          <Pencil />
        </button>
        {p.archived ? (
          <button className="icon-btn end" type="button" aria-label={t.settings.restoreAria(p.name)} onClick={() => restore(p)}>
            <Restore />
          </button>
        ) : confirm === p.id ? (
          <button className="btn danger small" type="button" onClick={() => remove(p)}>{t.common.delete}</button>
        ) : (
          <button className="icon-btn end" type="button" aria-label={t.settings.deleteAria(p.name)} onClick={() => setConfirm(p.id)}>
            <Trash />
          </button>
        )}
      </li>
    );

  return (
    <section>
      <h2 className="cap">
        {t.settings.managePlayers}
        <Info label={t.settings.aboutDelete}>{t.settings.infoDelete}</Info>
      </h2>
      <ul className="columns">{active.map(row)}</ul>
      {archived.length > 0 && (
        <>
          <h2 className="cap">{t.settings.archived}</h2>
          <ul className="columns">{archived.map(row)}</ul>
        </>
      )}
      {note && <p className="muted s15" role="status">{note}</p>}
      <ErrorLine error={error ?? players.error} />
    </section>
  );
}
