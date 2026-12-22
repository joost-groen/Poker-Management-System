import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Lines } from '../../line/engine.ts';
import { ring } from '../../line/shapes.ts';
import { onTheme } from '../../line/theme.ts';

interface Props {
  /** Angles of the seats, 90 is the bottom. */
  acting: number | null;
  winners: number[];
  /** Radii as a share of the box. */
  rx: number;
  ry: number;
}

/** The table's edge: one ring, with a swell at the player to act and a green one at the winner. */
export function TableRing({ acting, winners, rx, ry }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [engine] = useState(() => new Lines());
  const [size, setSize] = useState<[number, number] | null>(null);

  useLayoutEffect(() => {
    const box = canvas.current!;
    const measure = () => setSize((old) => (old && old[0] === box.clientWidth && old[1] === box.clientHeight ? old : [box.clientWidth, box.clientHeight]));
    measure();
    const o = new ResizeObserver(measure);
    o.observe(box);
    return () => o.disconnect();
  }, []);

  const won = winners.join();
  useLayoutEffect(() => {
    if (!size?.[0]) return;
    const [w, h] = size;
    const c = canvas.current!;
    const dpr = Math.min(devicePixelRatio || 1, 3);
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    engine.attach(c.getContext('2d')!, w, h, dpr);
    const lift = Math.min(w, h) * 0.05;
    const bumps = winners.length
      ? winners.map((a) => ({ a, h: lift, spread: 17, tint: 1 }))
      : acting === null ? [] : [{ a: acting, h: lift, spread: 17 }];
    engine.aim({ key: 'felt', lines: ring(w / 2, h / 2, w * rx, bumps, 5, h * ry), ring: [w / 2, h / 2] });
  }, [engine, size, acting, won, rx, ry]);

  useEffect(() => {
    const ctx = canvas.current!.getContext('2d')!;
    const off = onTheme(() => engine.repaint());
    return () => {
      off();
      engine.detach(ctx);
    };
  }, [engine]);

  return <canvas ref={canvas} aria-hidden="true" />;
}
