import { Hero } from '../../line/Hero.tsx';
import { balance } from '../../line/shapes.ts';

/** Running total as the balance line, starting at 0. */
export function Sparkline({ values, label }: { values: number[]; label: string }) {
  return (
    <div role="img" aria-label={label}>
      <Hero height={170} scene={(w, s) => ({ key: 'play-balance', ...balance(w, 16 * s, 136 * s, [0, ...values]) })} />
    </div>
  );
}
