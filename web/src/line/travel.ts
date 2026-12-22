import { reducedMotion } from './theme.ts';

// Labels that exist on both sides of a change (a name in the ranking and in the title of the player's page) move
// from the old place to the new one. Mark them with data-k; data-a="r"/"c" says which edge of the text to follow.

const EASE = 'cubic-bezier(.22,1,.3,1)';
/** Data that takes longer than this to arrive is a new screen, not a move. */
const WAIT_MS = 600;

let from: Map<string, DOMRect> | null = null;
let taken = 0;

const visible = (r: DOMRect) => r.bottom > 0 && r.top < innerHeight && r.width > 0;

/** Remember where every marked label is now. Call right before the change. */
export function depart(root: ParentNode = document) {
  if (reducedMotion.matches) return;
  const map = new Map<string, DOMRect>();
  for (const el of root.querySelectorAll<HTMLElement>('[data-k]')) {
    const r = el.getBoundingClientRect();
    if (visible(r)) map.set(el.dataset.k!, r);
  }
  from = map;
  taken = performance.now();
}

/** Send the labels that found their match on their way; the others stay waiting for data that is still loading. */
export function arrive(duration = 700) {
  if (!from) return;
  if (performance.now() - taken > WAIT_MS || !from.size) {
    from = null;
    return;
  }
  const moves: [HTMLElement, DOMRect, DOMRect][] = [];
  for (const el of document.querySelectorAll<HTMLElement>('[data-k]')) {
    const old = from.get(el.dataset.k!);
    if (!old) continue;
    from.delete(el.dataset.k!);
    const now = el.getBoundingClientRect();
    if (visible(now)) moves.push([el, old, now]);
  }
  for (const [el, old, now] of moves) {
    const align = el.dataset.a === 'r' ? 1 : el.dataset.a === 'c' ? 0.5 : 0;
    const scale = old.height / now.height;
    const dx = old.left + old.width * align - (now.left + now.width * align);
    const dy = old.top + old.height / 2 - (now.top + now.height / 2);
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(scale - 1) < 0.02) continue;
    el.style.transformOrigin = `${align * 100}% 50%`;
    el.animate(
      [{ translate: `${dx}px ${dy}px`, scale: `${scale}`, opacity: 1 }, { translate: '0px 0px', scale: '1', opacity: 1 }],
      { duration, easing: EASE },
    );
  }
}

/** A change on the same screen: remember, change, and let the next render play it. */
export function move(change: () => void) {
  depart();
  change();
}
