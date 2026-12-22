import { useSyncExternalStore } from 'react';
import { depart } from './line/travel.ts';

// Hash routing keeps the app a static bundle that works from any host or a native webview.
export type Route =
  | { name: 'games' }
  | { name: 'new' }
  | { name: 'game'; id: number }
  | { name: 'settle'; id: number }
  | { name: 'ranking' }
  | { name: 'stats' }
  | { name: 'settings' }
  | { name: 'tv'; id: number | null }
  | { name: 'player'; id: number }
  /** The online poker section routes the rest of the path itself. */
  | { name: 'online'; path: string[] };

function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const id = Number(parts[1]);
  switch (parts[0]) {
    case 'new':
      return { name: 'new' };
    case 'ranking':
      return { name: 'ranking' };
    case 'stats':
      return { name: 'stats' };
    case 'settings':
      return { name: 'settings' };
    case 'tv':
      return { name: 'tv', id: id || null };
    case 'game':
      if (id) return parts[2] === 'settle' ? { name: 'settle', id } : { name: 'game', id };
      break;
    case 'player':
      if (id) return { name: 'player', id };
      break;
    case 'online':
      return { name: 'online', path: parts.slice(1) };
  }
  return { name: 'games' };
}

// Own history of this visit: where a page was opened from, and how far each one was scrolled.
interface Visit { path: string; scroll: number }
const here = () => location.hash.replace(/^#/, '') || '/';
const trail: Visit[] = [{ path: here(), scroll: 0 }];
let restore = 0;
history.scrollRestoration = 'manual';

// Registered before React listens, so the page that is about to go away is still in the document.
window.addEventListener('hashchange', () => {
  const path = here();
  const current = trail[trail.length - 1];
  if (current.path === path) return;
  current.scroll = scrollY;
  depart();
  if (trail[trail.length - 2]?.path === path) {
    trail.pop();
    restore = trail[trail.length - 1].scroll;
  } else {
    if (replacing) trail.pop();
    trail.push({ path, scroll: 0 });
    if (trail.length > 50) trail.shift();
    restore = 0;
  }
  replacing = false;
});
let replacing = false;

/** Puts the page where it was when it is opened again, and new pages at the top. */
export function restoreScroll() {
  scrollTo({ top: restore, behavior: 'instant' });
}

/** The page is being opened again further down: a long list has to be complete at once. */
export const returning = () => restore > 0;

/** Where "back" leads: the page this one was opened from if that makes sense, else its usual parent. */
export function backTo(parent: string, ...others: RegExp[]): string {
  const from = trail[trail.length - 2]?.path;
  return from !== undefined && from !== parent && others.some((o) => o.test(from)) ? from : parent;
}

const subscribe = (fn: () => void) => {
  window.addEventListener('hashchange', fn);
  return () => window.removeEventListener('hashchange', fn);
};

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  return parse(hash);
}

export function go(path: string, replace = false) {
  if (here() === path) return;
  if (replace) {
    replacing = true;
    location.replace(`#${path}`);
  } else location.hash = path;
}
