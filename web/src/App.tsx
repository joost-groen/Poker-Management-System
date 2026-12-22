import { lazy, Suspense, useEffect, useLayoutEffect, useState, type FormEvent, type ReactNode } from 'react';
import type { Meta } from '../../shared/types.ts';
import { api, errorText, getPin, getServer, isNative, needsServer, onDisconnected, setPin, setServer } from './api.ts';
import { Info } from './components/Info.tsx';
import { ErrorLine, TabBar } from './components/Layout.tsx';
import { Logo } from './components/Logo.tsx';
import { SpineDefs } from './components/Rows.tsx';
import { useT } from './i18n.ts';
import { Hero } from './line/Hero.tsx';
import { Game } from './pages/Game.tsx';
import { Games } from './pages/Games.tsx';
import { NewGame } from './pages/NewGame.tsx';
import { PlayerPage } from './pages/PlayerPage.tsx';
import { Ranking } from './pages/Ranking.tsx';
import { Settings } from './pages/Settings.tsx';
import { Settle } from './pages/Settle.tsx';
import { Stats } from './pages/Stats.tsx';
import { restoreScroll, useRoute, type Route } from './router.ts';

// Loaded on first visit, so Poker Bank itself stays small and fast.
const Online = lazy(() => import('./online/OnlineApp.tsx'));
const Tv = lazy(() => import('./pages/Tv.tsx'));

/** The tab a page belongs to; TV mode and Play bring their own frame. */
const SECTION: Partial<Record<Route['name'], 'games' | 'ranking' | 'stats' | 'settings'>> =
  { games: 'games', new: 'games', game: 'games', settle: 'games', ranking: 'ranking', player: 'ranking', stats: 'stats', settings: 'settings' };

export function App() {
  // 'required': no server or a rejected code; 'optional': opened from Settings, so it can be cancelled.
  const [connect, setConnect] = useState<'required' | 'optional' | null>(needsServer() ? 'required' : null);
  const route = useRoute();

  const place = location.hash;
  useLayoutEffect(restoreScroll, [place]);
  useEffect(() => onDisconnected((voluntary) => setConnect(voluntary ? 'optional' : 'required')), []);
  useEffect(() => {
    // Probe once: a server with an access code rejects us until one is entered.
    if (!needsServer()) api<Meta>('/meta').then((m) => m.auth && api('/players').catch(() => {})).catch(() => {});
  }, []);

  if (connect) return <Connect cancellable={connect === 'optional'} onDone={() => setConnect(null)} />;

  const section = SECTION[route.name];
  return (
    <>
      <Suspense fallback={<main className="page" />}>{screen(route)}</Suspense>
      {section && <TabBar active={section} />}
      <SpineDefs />
    </>
  );
}

function screen(route: Route): ReactNode {
  switch (route.name) {
    case 'new':
      return <NewGame />;
    case 'game':
      return <Game key={route.id} id={route.id} />;
    case 'settle':
      return <Settle key={route.id} id={route.id} />;
    case 'ranking':
      return <Ranking />;
    case 'stats':
      return <Stats />;
    case 'settings':
      return <Settings />;
    case 'tv':
      return <Tv key={route.id ?? 'current'} id={route.id} />;
    case 'player':
      return <PlayerPage key={route.id} id={route.id} />;
    case 'online':
      return <Online path={route.path} />;
    default:
      return <Games />;
  }
}

function Connect({ cancellable, onDone }: { cancellable: boolean; onDone: () => void }) {
  const t = useT();
  const [address, setAddress] = useState(getServer());
  const [code, setCode] = useState(getPin());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    if (isNative) setServer(address);
    setPin(code);
    try {
      const meta = await api<Meta>('/meta');
      if (meta.auth) await api('/players');
      onDone();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <main className="page login">
      <Hero height={300} scene={null}>
        {(w, s) => <h1 style={{ left: w / 2, top: 150 * s }}><Logo size="large" /><span>Poker Bank</span></h1>}
      </Hero>
      <form onSubmit={submit}>
        {isNative && (
          <>
            <label className="cap" htmlFor="server">
              {t.connect.server}
              <Info label={t.connect.aboutServer}>{t.connect.infoServer}</Info>
            </label>
            <input id="server" className="field" type="url" inputMode="url" autoCapitalize="off" autoCorrect="off"
              placeholder="poker.example.com" value={address} onChange={(e) => setAddress(e.target.value)} />
          </>
        )}
        <label className="cap" htmlFor="code">
          {t.connect.accessCode}
          <Info label={t.connect.aboutAccessCode}>{t.connect.infoAccessCode}</Info>
        </label>
        <input id="code" className="field" type="password" autoComplete="current-password"
          value={code} onChange={(e) => setCode(e.target.value)} />
        <ErrorLine error={error} />
        <button className="btn solid" type="submit" disabled={busy || (isNative && !address.trim())}>{t.connect.connect}</button>
        {cancellable && <button className="btn" type="button" onClick={onDone}>{t.common.cancel}</button>}
      </form>
    </main>
  );
}
