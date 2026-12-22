import { useSyncExternalStore } from 'react';

// The theme follows the device. CSS does it with prefers-color-scheme; canvases read their colours here.
// Black on white is not dark mode inverted: every colour is picked for its ground (same values as in styles.css).

export type Tone = 'win' | 'loss' | 'ink' | 'accent' | 'h0' | 'h1' | 'h2' | 'h3';
export type Rgb = [number, number, number];

const PALETTE = {
  dark: { bg: '#000000', ink: '#ffffff', win: '#22b39a', loss: '#f0563c', accent: '#5b8cff', h0: '#5b8cff', h1: '#e0a020', h2: '#e23fa0', h3: '#5fd4dc' },
  light: { bg: '#ffffff', ink: '#0b0b0c', win: '#0f9d63', loss: '#e8452b', accent: '#1c39f0', h0: '#1c39f0', h1: '#d99000', h2: '#c02fb0', h3: '#12a5b5' },
};

const query = window.matchMedia('(prefers-color-scheme: light)');
export const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const cache = new Map<string, Rgb>();
export function rgb(tone: Tone | 'bg'): Rgb {
  const hex = PALETTE[query.matches ? 'light' : 'dark'][tone];
  let c = cache.get(hex);
  if (!c) cache.set(hex, (c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb));
  return c;
}

export const css = (tone: Tone | 'bg', alpha = 1) => `rgba(${rgb(tone).join(',')},${alpha})`;

export function onTheme(fn: () => void) {
  query.addEventListener('change', fn);
  return () => query.removeEventListener('change', fn);
}

export const useLight = () => useSyncExternalStore(onTheme, () => query.matches);
