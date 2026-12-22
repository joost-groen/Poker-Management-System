import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { reducedMotion } from './theme.ts';

/** A big number whose digits roll to their new value. */
export function Num({ value, className = '', k, a, style }: { value: string; className?: string; k?: string; a?: 'r' | 'c'; style?: CSSProperties }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (ref.current) roll(ref.current, value);
  }, [value]);
  return (
    <span className={`num ${className}`} data-k={k} data-a={a} style={style}>
      <span className="sr-only">{value}</span>
      <span className="ro" aria-hidden="true" ref={ref} />
    </span>
  );
}

function roll(el: HTMLElement, value: string) {
  const chars = [...value];
  // Digits are matched from the right, so €95 → €105 grows a digit in front.
  while (el.children.length > chars.length) el.firstElementChild!.remove();
  while (el.children.length < chars.length) el.prepend(document.createElement('b'));
  const digits = chars.filter((c) => /\d/.test(c)).length;
  let k = 0;
  chars.forEach((c, i) => {
    const cell = el.children[i] as HTMLElement;
    if (/\d/.test(c)) {
      let strip = cell.querySelector('i');
      if (!strip) {
        cell.className = '';
        cell.innerHTML = '<u>0</u><i>0\n1\n2\n3\n4\n5\n6\n7\n8\n9</i>';
        strip = cell.querySelector('i')!;
        strip.style.transform = 'translate(-50%, 0)';
        if (!reducedMotion.matches) strip.getBoundingClientRect();
      }
      strip.style.transitionDelay = `${(digits - 1 - k++) * 45}ms`;
      strip.style.transform = `translate(-50%, ${-Number(c) * 1.1}em)`;
      cell.firstChild!.textContent = c;
    } else if (cell.textContent !== c || cell.firstElementChild) {
      cell.textContent = c;
      cell.className = 'x';
    }
  });
}
