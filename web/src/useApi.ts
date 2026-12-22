import { useCallback, useEffect, useRef, useState } from 'react';
import { api, cached, errorText, remember } from './api.ts';

type Update<T> = T | ((old: T | null) => T | null);

/**
 * GET a resource. What was loaded before shows at once while the current state is fetched; `pollMs` keeps shared
 * screens (a live game on several phones) in sync. A null path waits.
 */
export function useApi<T>(path: string | null, pollMs = 0) {
  const [state, setState] = useState<{ path: string | null; data: T | null }>(() => ({ path, data: path === null ? null : cached<T>(path) }));
  const [error, setError] = useState<string | null>(null);
  // Counts own changes: an answer that was already on its way when one happened is out of date.
  const edits = useRef(0);

  // Another path: never show the old one's data, not even for one frame.
  let { data } = state;
  if (state.path !== path) {
    data = path === null ? null : cached<T>(path);
    setState({ path, data });
  }

  const setData = useCallback((next: Update<T>) => {
    edits.current++;
    setState((s) => {
      const value = typeof next === 'function' ? (next as (old: T | null) => T | null)(s.data) : next;
      return { ...s, data: value !== null && path !== null ? remember(path, value) : value };
    });
  }, [path]);

  const reload = useCallback(async () => {
    if (path === null) return;
    const before = edits.current;
    try {
      const answer = await api<T>(path);
      if (before !== edits.current) return;
      const fresh = remember(path, answer);
      setState((s) => (s.path !== path || s.data === fresh ? s : { path, data: fresh }));
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  }, [path]);

  useEffect(() => {
    setError(null);
    reload();
    if (!pollMs) return;
    const tick = () => document.visibilityState === 'visible' && reload();
    const t = setInterval(tick, pollMs);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [reload, pollMs]);

  return { data, setData, error, setError, reload };
}
