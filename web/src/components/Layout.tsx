import { useId, useLayoutEffect, type CSSProperties, type ReactNode } from 'react';
import { prefetch } from '../api.ts';
import { useLang, useT } from '../i18n.ts';
import { arrive } from '../line/travel.ts';
import { PLAY_LABEL } from '../online/label.ts';
import { periodQuery, usePeriod } from '../period.ts';
import { Back, Bars, Cards, Gear, Pulse, Screen, Spade } from './Icons.tsx';
import { Logo } from './Logo.tsx';

interface PageProps {
  title: ReactNode;
  back?: string;
  /** Right side of the header. */
  actions?: ReactNode;
  /** A second header row, e.g. tabs. */
  below?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function Page({ title, back, actions, below, className = '', children }: PageProps) {
  const t = useT();
  // Every render may bring labels that are still on their way from the last screen.
  useLayoutEffect(() => arrive());
  return (
    <main className={`page ${className}`}>
      <header className="hd">
        <div className="hd-row">
          {back !== undefined && <a className="icon-btn back" href={`#${back}`} aria-label={t.nav.back}><Back /></a>}
          {typeof title === 'string' ? <h1><span data-k="title">{title}</span></h1> : title}
          {actions && <div className="hd-actions">{actions}</div>}
        </div>
        {below}
      </header>
      {children}
    </main>
  );
}

type Section = 'games' | 'ranking' | 'stats' | 'settings';
const ORDER: (Section | 'play')[] = ['games', 'ranking', 'stats', 'play', 'settings'];

/** Bottom tab bar on phones; a sidebar with the brand and TV mode on desktop. "Play" opens the online section. */
export function TabBar({ active }: { active: Section }) {
  const t = useT();
  const lang = useLang();
  const query = periodQuery(usePeriod());
  // The answer is often there before the finger is up.
  const tab = (key: Section, href: string, icon: ReactNode, label: string, path?: string) => (
    <a href={href} aria-current={active === key ? 'page' : undefined}
      onPointerDown={path ? () => prefetch(path) : undefined}>
      {icon}
      {label}
    </a>
  );
  return (
    <nav className="tabbar" aria-label={t.nav.sections} style={{ '--tab': ORDER.indexOf(active) } as CSSProperties}>
      <span className="brand"><Logo />Poker Bank</span>
      <span className="tab-mark" aria-hidden="true" />
      {tab('games', '#/', <Cards />, t.nav.games, '/games')}
      {tab('ranking', '#/ranking', <Bars />, t.nav.ranking, `/ranking${query}`)}
      {tab('stats', '#/stats', <Pulse />, t.nav.stats, `/stats${query}`)}
      <a href="#/online">
        <Spade />
        {PLAY_LABEL[lang]}
      </a>
      {tab('settings', '#/settings', <Gear />, t.nav.settings)}
      <a className="tv-link" href="#/tv">
        <Screen size={24} />
        {t.nav.tv}
      </a>
    </nav>
  );
}

export function ErrorLine({ error }: { error: string | null }) {
  return error ? <p className="error" role="alert">{error}</p> : null;
}

/** One of a few options as plain words, the chosen one underlined. */
export function Choice<T extends string | number>({ value, options, onChange, label, className = '' }: {
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div className={`choice ${className}`} role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}><span>{text}</span></button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label, info, disabled }: { checked: boolean; onChange: (on: boolean) => void; label: string; info?: ReactNode; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="line">
      <label className="switch-label" htmlFor={id}>{label}</label>
      {info}
      <input id={id} type="checkbox" role="switch" className="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </div>
  );
}

export function Figure({ label, value, info, tone = '' }: { label: string; value: string; info?: ReactNode; tone?: string }) {
  return (
    <div className="figure">
      <span className={`figure-value ${tone}`}>{value}</span>
      <span className="figure-label">{label}{info}</span>
    </div>
  );
}

/** Label on the left, value on the right. */
export function Fact({ label, value, info }: { label: string; value: ReactNode; info?: ReactNode }) {
  return (
    <li className="line">
      <span className="grow muted fact-label">{label}{info}</span>
      <span className="big">{value}</span>
    </li>
  );
}
