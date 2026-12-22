import { useState, type CSSProperties, type PointerEvent } from 'react';

/** Finger or mouse along a picture; arrow keys do the same. */
export function Scrub({ label, value, max, text, onMove, onStep, onEnd, style }: {
  label: string;
  value: number;
  max: number;
  text: string;
  onMove: (x: number) => void;
  onStep: (value: number) => void;
  onEnd?: () => void;
  style: CSSProperties;
}) {
  const [down, setDown] = useState(false);
  const x = (e: PointerEvent) => e.clientX - e.currentTarget.parentElement!.getBoundingClientRect().left;
  const end = () => {
    setDown(false);
    onEnd?.();
  };
  return (
    <div className="scrub" role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-valuetext={text} style={style}
      onPointerDown={(e) => {
        // Vertical swipes still scroll the page: the browser then cancels the pointer.
        setDown(true);
        onMove(x(e));
        if (e.pointerType === 'mouse') e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => (down || (onEnd && e.pointerType === 'mouse')) && onMove(x(e))}
      onPointerUp={(e) => (e.pointerType === 'mouse' && onEnd ? setDown(false) : end())}
      onPointerCancel={end}
      onPointerLeave={() => !down && onEnd?.()}
      onBlur={onEnd}
      onKeyDown={(e) => {
        const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        onStep(Math.min(max, Math.max(0, value + step)));
      }} />
  );
}
