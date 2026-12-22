import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { lines as shared, type Lines, type Scene } from './engine.ts';
import { calm, scaleFor } from './shapes.ts';
import { onTheme } from './theme.ts';

/** Best guess before the first measurement: the previous picture's width. */
let lastWidth = 0;

interface Props {
  /** Height at 390 px width; scales with the picture. */
  height: number;
  /** Null while data is loading: the ring at rest. */
  scene: ((w: number, scale: number, h: number) => Scene) | null;
  children?: (w: number, scale: number, h: number) => ReactNode;
  /** Fill the parent's height and scale to whatever fits (TV mode). */
  fit?: boolean;
  engine?: Lines;
  className?: string;
  /** Where the resting ring sits, at 390 px width. */
  rest?: [cy: number, r: number];
}

/** The picture at the top of a page. The lines belong to the engine, not to the page: they carry on from the last one. */
export function Hero({ height, scene, children, fit, engine = shared, className = '', rest = [150, 102] }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [w, setW] = useState(() => lastWidth || Math.min(innerWidth, 480));
  const [room, setRoom] = useState(0);
  const s = fit ? Math.min(w / 390, (room || height) / height) : scaleFor(w);
  const h = fit ? room || height : Math.round(height * s);
  // Lines that grow out of a list row start below the picture.
  const [bleed] = useState(() => (engine.pending ? innerHeight : 0));

  useLayoutEffect(() => {
    const measure = () => {
      const width = box.current?.clientWidth;
      if (width) setW(fit ? width : (lastWidth = width));
      if (fit) setRoom(box.current?.clientHeight ?? 0);
    };
    measure();
    const o = new ResizeObserver(measure);
    o.observe(box.current!);
    return () => o.disconnect();
  }, [fit]);

  useLayoutEffect(() => {
    const c = canvas.current!;
    const ctx = c.getContext('2d')!;
    const dpr = Math.min(devicePixelRatio || 1, w < 600 ? 3 : 2);
    const [cw, ch] = [Math.round(w * dpr), Math.round((h + bleed) * dpr)];
    if (c.width !== cw || c.height !== ch) {
      c.width = cw;
      c.height = ch;
    }
    engine.thick = Math.max(1, s / 1.5);
    engine.attach(ctx, w, h + bleed, dpr);
    const r = box.current!.getBoundingClientRect();
    engine.aim(scene ? scene(w, s, h) : calm(w, rest[0] * s, rest[1] * s), r);
  });

  useEffect(() => {
    const ctx = canvas.current!.getContext('2d')!;
    const off = onTheme(() => engine.repaint());
    return () => {
      off();
      engine.detach(ctx);
    };
  }, [engine]);

  return (
    <div className={`hero ${className}`} ref={box} style={{ height: fit ? '100%' : h }}>
      <canvas ref={canvas} aria-hidden="true" style={{ width: w, height: h + bleed }} />
      {children?.(w, s, h)}
    </div>
  );
}

/** A text on the picture: x/y is its left edge, right edge ("r") or centre ("c"), and always its vertical centre. */
export function At({ x, y, a, className = '', children, style }: { x: number; y: number; a?: 'r' | 'c'; className?: string; children: ReactNode; style?: CSSProperties }) {
  return (
    <div className={`at ${a ?? ''} ${className}`} style={{ transform: `translate(${Math.round(x)}px, ${Math.round(y)}px)`, ...style }}>
      <div>{children}</div>
    </div>
  );
}
