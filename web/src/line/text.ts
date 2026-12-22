import { useSyncExternalStore } from 'react';

let ctx: CanvasRenderingContext2D | null = null;
let version = 0;

/** Width of a text in the app's font: columns that lines are drawn into need it before layout. */
export function textWidth(text: string, size: number, weight = 400): number {
  ctx ??= document.createElement('canvas').getContext('2d')!;
  ctx.font = `${weight} ${size}px "Albert Sans", system-ui, sans-serif`;
  return ctx.measureText(text).width;
}

/** Re-renders once the font is there, so widths measured before are measured again. */
export function useFont(): number {
  return useSyncExternalStore(
    (fn) => {
      let alive = true;
      if (!version) document.fonts?.ready.then(() => ((version = 1), alive && fn()));
      return () => void (alive = false);
    },
    () => version,
  );
}
